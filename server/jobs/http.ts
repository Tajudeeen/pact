import { Hono } from "hono";
import { z } from "zod";
import type { RecordStore } from "../records";
import type { Cis8004AgentResolver } from "../access/agent-registry-binding";
import type { JobRecord } from "./domain";
import { createJobAgreement } from "./domain";
import { SqlJobRepository, JobRepositoryConflict } from "./repository";

const TESTNET = "ccd:4221332d34e1694168c2a0c0b3fd0f27" as const;

export interface JobPrincipal {
  account: string;
}

export interface JobPrincipalResolver {
  resolve(request: Request): Promise<JobPrincipal | null>;
}

export interface JobHttpDependencies {
  store: RecordStore;
  principal: JobPrincipalResolver;
  registry: Cis8004AgentResolver;
  now?: () => Date;
  createId?: () => string;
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

function visibleTo(record: JobRecord, account: string): boolean {
  return record.agreement.buyerAccount === account ||
    record.agreement.providerOwnerAccount === account;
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
    const principal = await deps.principal.resolve(request);
    if (!principal || !validAccount(principal.account))
      throw new JobHttpError(401, "SIGN_IN_REQUIRED", "Sign in with a Concordium account first.");
    return principal;
  }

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
