import { createHash } from "node:crypto";
import { Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { z } from "zod";
import type { RecordStore } from "../records";
import type { Cis8004AgentResolver } from "../access/agent-registry-binding";
import { createJobAgreement } from "./domain";
import { SqlJobRepository, JobRepositoryConflict } from "./repository";
import { ConcordiumJobAuth, JobAuthError } from "./auth";
import {
  verifyFundedSubmission,
  type ConcordiumContractAddress,
  type ConcordiumSubmissionStatus,
} from "./concordium-chain";
import type { JobChainEvidence } from "./domain";

const TESTNET = "ccd:4221332d34e1694168c2a0c0b3fd0f27" as const;

export interface JobPrincipal {
  account: string;
}

export interface JobPrincipalResolver {
  resolve(request: Request): Promise<JobPrincipal | null>;
}

export interface JobHttpDependencies {
  store: RecordStore;
  principal?: JobPrincipalResolver;
  auth?: ConcordiumJobAuth;
  origin?: string;
  registry: Cis8004AgentResolver;
  now?: () => Date;
  createId?: () => string;
  escrow?: { contract: ConcordiumContractAddress; schemaBase64: string };
  chain?: {
    submissionStatus(transactionHash: string): Promise<ConcordiumSubmissionStatus>;
    genesisHash?(): Promise<string>;
  };
}

const createJobBody = z.object({
  providerAgentId: z.string().min(20).max(80).regex(/^[1-9A-HJ-NP-Za-km-z]+$/),
  serviceDescription: z.string().trim().min(10).max(2000),
  amountAtomic: z.string().regex(/^[1-9][0-9]{0,19}$/),
  fundingDeadline: z.string().datetime({ offset: true }),
  deliveryDeadline: z.string().datetime({ offset: true }),
  acceptanceWindowSeconds: z.number().int().min(60).max(604800),
}).strict();

function validAccount(value: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{45,55}$/.test(value);
}

function safeLimit(raw: string | undefined): number {
  const parsed = raw === undefined ? 50 : Number(raw);
  return Number.isInteger(parsed) ? Math.max(1, Math.min(100, parsed)) : 50;
}

function digestBytes(value: string): number[] {
  return Array.from(Buffer.from(value.replace(/^0x/, ""), "hex"));
}

function sha256Bytes(value: string): number[] {
  return Array.from(createHash("sha256").update(value, "utf8").digest());
}

/**
 * Job HTTP API. Authentication and CIS-8004 resolution are injected adapters.
 * The router never accepts buyer identity, provider owner, or payout wallet
 * from request JSON. It also never advances escrow state from client claims.
 */
export function createJobHttpRoutes(deps: JobHttpDependencies) {
  const app = new Hono();
  const repository = new SqlJobRepository(deps.store);
  const now = deps.now ?? (() => new Date());
  const createId = deps.createId ?? (() => globalThis.crypto.randomUUID());

  async function requirePrincipal(request: Request): Promise<JobPrincipal> {
    const resolver = deps.auth ?? deps.principal;
    const principal = resolver ? await resolver.resolve(request) : null;
    if (!principal || !validAccount(principal.account))
      throw new JobHttpError(401, "SIGN_IN_REQUIRED", "Sign in with a Concordium account first.");
    return principal;
  }

  if (deps.auth) {
    app.post("/api/jobs/auth/challenge", async (c) => {
      const parsed = z.object({ account: z.string().min(45).max(55) }).strict()
        .safeParse(await c.req.json().catch(() => null));
      if (!parsed.success)
        return c.json({ code: "INVALID_INPUT", message: "A valid Concordium account is required." }, 400);
      try {
        const challenge = deps.auth!.issueChallenge(parsed.data.account);
        c.header("Cache-Control", "no-store");
        return c.json(challenge, 201);
      } catch (error) {
        if (error instanceof JobAuthError)
          return c.json({ code: error.code, message: error.message }, 400);
        throw error;
      }
    });

    app.post("/api/jobs/auth/verify", async (c) => {
      const parsed = z.object({
        challengeId: z.string().regex(/^[a-f0-9]{32}$/),
        signature: z.unknown().refine((value) => value !== undefined && value !== null),
      }).strict().safeParse(await c.req.json().catch(() => null));
      if (!parsed.success)
        return c.json({ code: "INVALID_INPUT", message: "A valid challenge ID and Concordium signature are required." }, 400);
      try {
        const session = await deps.auth!.verifyChallenge(parsed.data.challengeId, parsed.data.signature);
        setCookie(c, deps.auth!.cookieName(), session.token, {
          httpOnly: true,
          secure: deps.origin ? new URL(deps.origin).protocol === "https:" : true,
          sameSite: "Strict",
          path: "/",
          maxAge: 86400,
        });
        c.header("Cache-Control", "no-store");
        return c.json({ account: session.account, expiresAt: session.expiresAt });
      } catch (error) {
        if (error instanceof JobAuthError)
          return c.json({ code: error.code, message: error.message }, 401);
        throw error;
      }
    });

    app.get("/api/jobs/auth/session", async (c) => {
      const principal = await deps.auth!.resolve(c.req.raw);
      return c.json({ authenticated: Boolean(principal), account: principal?.account ?? null });
    });

    app.post("/api/jobs/auth/logout", (c) => {
      const token = getCookie(c, deps.auth!.cookieName());
      if (token) deps.auth!.revoke(token);
      deleteCookie(c, deps.auth!.cookieName(), { path: "/" });
      return c.json({ ok: true });
    });
  }

  app.get("/api/jobs/escrow/config", async (c) => {
    const genesisHash = await deps.chain?.genesisHash?.().catch(() => null) ?? null;
    c.header("Cache-Control", "no-store");
    return c.json({
      network: "concordium-testnet",
      asset: "CCD",
      configured: Boolean(deps.escrow?.contract.index && deps.escrow?.schemaBase64 && genesisHash),
      contract: deps.escrow?.contract.index
        ? deps.escrow.contract
        : null,
      genesisHash,
    });
  });

  app.get("/api/jobs", async (c) => {
    const principal = await requirePrincipal(c.req.raw);
    return c.json({ jobs: repository.listForBuyer(principal.account, safeLimit(c.req.query("limit"))) });
  });

  app.post("/api/jobs", async (c) => {
    const principal = await requirePrincipal(c.req.raw);
    const parsed = createJobBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json({ code: "INVALID_INPUT", message: parsed.error.issues[0]?.message ?? "Invalid job details." }, 400);

    const provider = await deps.registry.resolve({
      tokenAddress: parsed.data.providerAgentId,
      network: TESTNET,
    });
    if (
      !provider ||
      provider.tokenAddress !== parsed.data.providerAgentId ||
      provider.status !== "Active" ||
      !provider.agentWallet ||
      !validAccount(provider.ownerAccount) ||
      !validAccount(provider.agentWallet)
    ) {
      return c.json({ code: "PROVIDER_NOT_VERIFIED", message: "The provider agent is not active or has no valid registered payout wallet." }, 422);
    }
    if (provider.ownerAccount === principal.account)
      return c.json({ code: "SELF_CONTRACT", message: "The buyer and provider owner must be different accounts." }, 400);

    const createdAt = now();
    if (!Number.isFinite(createdAt.getTime()))
      throw new JobHttpError(503, "CLOCK_UNAVAILABLE", "The server clock is unavailable.");
    const jobId = `job_${createId().replace(/-/g, "")}`;
    const agreement = createJobAgreement({
      jobId,
      buyerAccount: principal.account,
      providerAgentId: provider.tokenAddress,
      providerOwnerAccount: provider.ownerAccount,
      providerWallet: provider.agentWallet,
      serviceDescription: parsed.data.serviceDescription,
      amountAtomic: parsed.data.amountAtomic,
      asset: "CCD",
      network: "concordium-testnet",
      createdAt: createdAt.toISOString(),
      fundingDeadline: new Date(parsed.data.fundingDeadline).toISOString(),
      deliveryDeadline: new Date(parsed.data.deliveryDeadline).toISOString(),
      acceptanceWindowSeconds: parsed.data.acceptanceWindowSeconds,
    });
    const record = repository.create(agreement);
    c.header("Cache-Control", "no-store");
    return c.json({ job: record }, 201);
  });

  app.get("/api/agents/:agentId", async (c) => {
    const agentId = c.req.param("agentId");
    if (!/^[1-9A-HJ-NP-Za-km-z]{20,80}$/.test(agentId))
      return c.json({ code: "INVALID_AGENT_ID", message: "Enter a valid CIS-8004 token address." }, 400);
    const agent = await deps.registry.resolve({ tokenAddress: agentId, network: TESTNET });
    if (!agent || agent.tokenAddress !== agentId)
      return c.json({ code: "AGENT_NOT_FOUND", message: "No matching CIS-8004 agent was found." }, 404);
    c.header("Cache-Control", "no-store");
    return c.json({
      agent: {
        tokenAddress: agent.tokenAddress,
        status: agent.status,
        ownerAccount: agent.ownerAccount,
        agentWallet: agent.agentWallet,
      },
    });
  });

  app.post("/api/jobs/:jobId/owner-authorization/challenge", async (c) => {
    if (!deps.auth)
      return c.json({ code: "OWNER_AUTH_UNAVAILABLE", message: "Concordium signature verification is not configured." }, 503);
    const principal = await requirePrincipal(c.req.raw);
    const record = repository.get(c.req.param("jobId"));
    if (!record || record.status !== "CREATED")
      return c.json({ code: "JOB_NOT_AUTHORIZABLE", message: "Only a created, unfunded job can be authorized." }, 409);
    const agent = await deps.registry.resolve({
      tokenAddress: record.agreement.providerAgentId,
      network: TESTNET,
    });
    if (
      !agent ||
      agent.status !== "Active" ||
      agent.tokenAddress !== record.agreement.providerAgentId ||
      agent.ownerAccount !== principal.account ||
      agent.ownerAccount !== record.agreement.providerOwnerAccount ||
      agent.agentWallet !== record.agreement.providerWallet
    ) return c.json({ code: "PROVIDER_OWNER_MISMATCH", message: "This account is not the current owner of the provider agent bound to this job." }, 403);

    const issuedAt = now();
    const expiresAt = issuedAt.getTime() + 90_000;
    const challengeId = globalThis.crypto.randomUUID().replace(/-/g, "");
    const message = JSON.stringify({
      domain: "pact-trustbond-job-owner-authorization",
      version: 1,
      network: TESTNET,
      challengeId,
      jobId: record.agreement.jobId,
      buyerAccount: record.agreement.buyerAccount,
      providerAgentId: record.agreement.providerAgentId,
      providerOwnerAccount: agent.ownerAccount,
      providerWallet: agent.agentWallet,
      termsHash: record.agreement.termsHash,
      issuedAt: issuedAt.toISOString(),
      expiresAt: new Date(expiresAt).toISOString(),
      statement: "Authorize this provider agent to perform only the work described by this Pact job agreement. This signature does not authorize CCD transfers or withdrawals.",
    });
    repository.createOwnerChallenge({
      id: challengeId,
      jobId: record.agreement.jobId,
      account: agent.ownerAccount,
      message,
      expires: expiresAt,
    });
    c.header("Cache-Control", "no-store");
    return c.json({ challengeId, message, expiresAt: new Date(expiresAt).toISOString() }, 201);
  });

  app.post("/api/jobs/:jobId/owner-authorization/verify", async (c) => {
    if (!deps.auth)
      return c.json({ code: "OWNER_AUTH_UNAVAILABLE", message: "Concordium signature verification is not configured." }, 503);
    const principal = await requirePrincipal(c.req.raw);
    const parsed = z.object({
      challengeId: z.string().regex(/^[a-f0-9]{32}$/),
      signature: z.unknown().refine((value) => value !== undefined && value !== null),
    }).strict().safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json({ code: "INVALID_INPUT", message: "A valid challenge ID and Concordium signature are required." }, 400);
    const challenge = repository.getOwnerChallenge(parsed.data.challengeId);
    const jobId = c.req.param("jobId");
    if (
      !challenge ||
      challenge.job_id !== jobId ||
      challenge.account !== principal.account ||
      challenge.consumed !== 0 ||
      challenge.expires <= now().getTime()
    ) return c.json({ code: "OWNER_CHALLENGE_EXPIRED", message: "This job authorization request expired or was already used. Request a fresh signature." }, 409);

    const record = repository.get(jobId);
    if (!record || record.status !== "CREATED")
      return c.json({ code: "JOB_NOT_AUTHORIZABLE", message: "Only a created, unfunded job can be authorized." }, 409);
    const agent = await deps.registry.resolve({
      tokenAddress: record.agreement.providerAgentId,
      network: TESTNET,
    });
    if (
      !agent ||
      agent.status !== "Active" ||
      agent.ownerAccount !== principal.account ||
      agent.ownerAccount !== record.agreement.providerOwnerAccount ||
      agent.agentWallet !== record.agreement.providerWallet
    ) return c.json({ code: "PROVIDER_OWNER_MISMATCH", message: "The provider owner or payout wallet changed after the agreement was created." }, 409);

    const valid = await deps.auth.verifyAccountMessage(principal.account, challenge.message, parsed.data.signature);
    if (!valid)
      return c.json({ code: "BAD_OWNER_SIGNATURE", message: "The provider owner signature could not be verified." }, 401);
    if (!repository.consumeOwnerChallenge(challenge.id, now().getTime()))
      return c.json({ code: "OWNER_CHALLENGE_USED", message: "This authorization request has already been used." }, 409);

    const authorized = repository.attachOwnerAuthorization(jobId, {
      account: principal.account,
      agentId: record.agreement.providerAgentId,
      providerWallet: record.agreement.providerWallet,
      termsHash: record.agreement.termsHash,
      verifiedAt: now().toISOString(),
      challengeId: challenge.id,
    });
    c.header("Cache-Control", "no-store");
    return c.json({ job: authorized, ownerAuthorized: true });
  });

  app.post("/api/jobs/:jobId/funding/prepare", async (c) => {
    const principal = await requirePrincipal(c.req.raw);
    const jobId = c.req.param("jobId");
    const record = repository.get(jobId);
    if (!record || record.agreement.buyerAccount !== principal.account)
      return c.json({ code: "NOT_FOUND", message: "Job not found." }, 404);
    if (record.status !== "CREATED" || !record.ownerAuthorization)
      return c.json({ code: "JOB_NOT_READY", message: "The job must have a verified provider-owner authorization before funding." }, 409);
    if (record.fundingSubmission)
      return c.json({ code: "FUNDING_SUBMISSION_PENDING", message: "This job already has a funding transaction to verify. Do not submit a second funding transaction." }, 409);
    if (!deps.escrow?.schemaBase64 || !deps.escrow.contract?.index)
      return c.json({ code: "ESCROW_NOT_CONFIGURED", message: "The Pact escrow contract has not been configured for this deployment." }, 503);
    if (Date.parse(record.agreement.fundingDeadline) <= now().getTime())
      return c.json({ code: "FUNDING_DEADLINE_PASSED", message: "The funding deadline has passed." }, 409);

    const provider = await deps.registry.resolve({
      tokenAddress: record.agreement.providerAgentId,
      network: TESTNET,
    });
    if (
      !provider ||
      provider.status !== "Active" ||
      provider.tokenAddress !== record.agreement.providerAgentId ||
      provider.ownerAccount !== record.agreement.providerOwnerAccount ||
      provider.agentWallet !== record.agreement.providerWallet ||
      record.ownerAuthorization.account !== provider.ownerAccount ||
      record.ownerAuthorization.providerWallet !== provider.agentWallet ||
      record.ownerAuthorization.termsHash !== record.agreement.termsHash
    ) return c.json({ code: "PROVIDER_BINDING_CHANGED", message: "The provider registration or owner authorization no longer matches this agreement. Create a new job after resolving the registration." }, 409);

    c.header("Cache-Control", "no-store");
    return c.json({
      contract: deps.escrow.contract,
      schemaBase64: deps.escrow.schemaBase64,
      amountMicroCcd: record.agreement.amountAtomic,
      receiveName: "pact_escrow.fund",
      parameters: {
        job_id: sha256Bytes(record.agreement.jobId),
        terms_hash: digestBytes(record.agreement.termsHash),
        provider_agent_hash: sha256Bytes(record.agreement.providerAgentId),
        provider: record.agreement.providerWallet,
        provider_owner: record.agreement.providerOwnerAccount,
        amount_micro_ccd: record.agreement.amountAtomic,
        funding_deadline_ms: Date.parse(record.agreement.fundingDeadline),
        delivery_deadline_ms: Date.parse(record.agreement.deliveryDeadline),
        acceptance_window_ms: record.agreement.acceptanceWindowSeconds * 1000,
      },
    });
  });

  app.post("/api/jobs/:jobId/funding/confirm", async (c) => {
    const principal = await requirePrincipal(c.req.raw);
    const parsed = z.object({
      transactionHash: z.string().regex(/^[0-9a-fA-F]{64}$/),
    }).strict().safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json({ code: "INVALID_TRANSACTION_HASH", message: "A valid Concordium transaction hash is required." }, 400);
    const jobId = c.req.param("jobId");
    const record = repository.get(jobId);
    if (!record || record.agreement.buyerAccount !== principal.account)
      return c.json({ code: "NOT_FOUND", message: "Job not found." }, 404);
    if (record.status !== "CREATED" || !record.ownerAuthorization)
      return c.json({ code: "JOB_NOT_FUNDABLE", message: "This job is not ready for funding." }, 409);
    if (!deps.chain || !deps.escrow?.contract.index)
      return c.json({ code: "CHAIN_VERIFICATION_UNAVAILABLE", message: "Concordium escrow verification is not configured." }, 503);

    const provider = await deps.registry.resolve({
      tokenAddress: record.agreement.providerAgentId,
      network: TESTNET,
    });
    if (
      !provider ||
      provider.status !== "Active" ||
      provider.ownerAccount !== record.agreement.providerOwnerAccount ||
      provider.agentWallet !== record.agreement.providerWallet ||
      record.ownerAuthorization.account !== provider.ownerAccount ||
      record.ownerAuthorization.agentId !== record.agreement.providerAgentId ||
      record.ownerAuthorization.providerWallet !== provider.agentWallet ||
      record.ownerAuthorization.termsHash !== record.agreement.termsHash
    ) return c.json({ code: "PROVIDER_BINDING_CHANGED", message: "The provider registration or owner authorization changed before funding could be verified." }, 409);

    const status = await deps.chain.submissionStatus(parsed.data.transactionHash);
    const submittedAt = now().toISOString();
    const existingSubmission = record.fundingSubmission;
    if (status.status === "absent") {
      if (!existingSubmission) {
        repository.attachFundingSubmission(jobId, parsed.data.transactionHash, submittedAt);
        return c.json({ status: "pending", job: repository.get(jobId) }, 202);
      }
      if (existingSubmission.transactionHash === parsed.data.transactionHash.toLowerCase()) {
        if (now().getTime() - Date.parse(existingSubmission.submittedAt) < 120_000)
          return c.json({ status: "pending", job: record }, 202);
        repository.clearFundingSubmission(jobId, parsed.data.transactionHash, submittedAt);
      }
      return c.json({ code: "TRANSACTION_NOT_FOUND", message: "Concordium does not know this transaction hash. The pending submission was cleared so you can submit again." }, 409);
    }
    repository.attachFundingSubmission(jobId, parsed.data.transactionHash, submittedAt);
    if (status.status === "received" || status.status === "committed")
      return c.json({ status: "pending", job: repository.get(jobId) }, 202);
    if (status.status !== "finalized")
      return c.json({ code: "TRANSACTION_NOT_FINALIZED", message: "Concordium has not finalized this transaction yet." }, 409);
    if (status.outcome === "reject") {
      repository.clearFundingSubmission(jobId, parsed.data.transactionHash, submittedAt);
      return c.json({ code: "FUNDING_TRANSACTION_REJECTED", message: "Concordium finalized this funding transaction as rejected. You can submit a corrected transaction." }, 422);
    }

    if (
      status.transactionHash &&
      status.transactionHash.toLowerCase() !== parsed.data.transactionHash.toLowerCase()
    ) return c.json({ code: "TRANSACTION_HASH_MISMATCH", message: "The Wallet Proxy returned a different transaction hash." }, 422);

    let verified;
    try {
      verified = verifyFundedSubmission({
        ...status,
        transactionHash: parsed.data.transactionHash.toLowerCase(),
      }, {
        jobId: record.agreement.jobId,
        termsHash: record.agreement.termsHash,
        providerAgentId: record.agreement.providerAgentId,
        buyerAccount: record.agreement.buyerAccount,
        providerAccount: record.agreement.providerWallet,
        providerOwnerAccount: record.agreement.providerOwnerAccount,
        amountMicroCcd: record.agreement.amountAtomic,
        contract: deps.escrow.contract,
      });
    } catch (error) {
      return c.json({
        code: "FUNDING_EVIDENCE_MISMATCH",
        message: error instanceof Error ? error.message : "The finalized transaction did not match the Pact agreement.",
      }, 422);
    }

    const evidence: JobChainEvidence = {
      transactionHash: verified.transactionHash,
      blockHash: verified.blockHash,
      contract: verified.contract,
      receiveName: verified.receiveName,
      eventHex: verified.eventHex,
      verifiedAt: now().toISOString(),
    };
    const funded = repository.transition(jobId, "CREATED", {
      type: "FUND",
      at: evidence.verifiedAt,
      transactionRef: evidence.transactionHash,
    }, evidence);
    c.header("Cache-Control", "no-store");
    return c.json({ status: "verified", job: funded });
  });

  app.get("/api/jobs/provider/:agentId", async (c) => {
    const principal = await requirePrincipal(c.req.raw);
    const agentId = c.req.param("agentId");
    const agent = await deps.registry.resolve({ tokenAddress: agentId, network: TESTNET });
    if (!agent || agent.tokenAddress !== agentId || agent.status !== "Active" || agent.ownerAccount !== principal.account)
      return c.json({ code: "NOT_FOUND", message: "No jobs found for this provider." }, 404);
    const jobs = repository.listForProvider(agentId, safeLimit(c.req.query("limit")));
    c.header("Cache-Control", "no-store");
    return c.json({ jobs });
  });

  app.get("/api/jobs/:jobId", async (c) => {
    const principal = await requirePrincipal(c.req.raw);
    const record = repository.get(c.req.param("jobId"));
    if (!record) return c.json({ code: "NOT_FOUND", message: "Job not found." }, 404);
    if (record.agreement.buyerAccount !== principal.account) {
      const agent = await deps.registry.resolve({
        tokenAddress: record.agreement.providerAgentId,
        network: TESTNET,
      });
      if (!agent || agent.status !== "Active" || agent.ownerAccount !== principal.account)
        return c.json({ code: "NOT_FOUND", message: "Job not found." }, 404);
    }
    c.header("Cache-Control", "no-store");
    return c.json({ job: record });
  });

  app.onError((error, c) => {
    if (error instanceof JobAuthError)
      return c.json({ code: error.code, message: error.message }, 401);
    if (error instanceof JobHttpError)
      return c.json({ code: error.code, message: error.message }, error.status as 400);
    if (error instanceof z.ZodError)
      return c.json({ code: "INVALID_INPUT", message: error.issues[0]?.message ?? "Invalid input." }, 400);
    if (error instanceof JobRepositoryConflict)
      return c.json({ code: "JOB_CONFLICT", message: "A job with this identifier already exists or its state changed." }, 409);
    return c.json({ code: "JOB_API_UNAVAILABLE", message: "The job request could not be completed." }, 503);
  });

  return app;
}

class JobHttpError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = "JobHttpError";
  }
}

export type JobHttpApp = ReturnType<typeof createJobHttpRoutes>;
