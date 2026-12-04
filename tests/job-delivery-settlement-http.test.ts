import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Store } from "../server/store";
import { createJobAgreement } from "../server/jobs/domain";
import { SqlJobRepository } from "../server/jobs/repository";
import { createJobHttpRoutes } from "../server/jobs/http";
import type { ConcordiumJobAuth } from "../server/jobs/auth";
import type { ResolvedCis8004Agent } from "../server/access/agent-registry-binding";
import type { ConcordiumSubmissionStatus } from "../server/jobs/concordium-chain";

const buyer = "2xBpaHottqhwFZURMZW4uZduQvpxNDSy46iXMYs9kceNGaPpZX";
const owner = "2zQ3HVh7Ef6wQTJzEG1dqNwquVNUg5Js8EkvNrhwEevjL3kQoh";
const wallet = "2xdTv8awN1BjgYEw8W1BVXVtiEwG2b29U8KoZQqJrDuEqddseE";
const agentId = "2zQ3HVh7Ef6wQTJzEG1dqNwquVNUg5Js8EkvNrhwEevjL3kQoh";
const contract = { index: "100", subindex: "0" };
const amountMicroCcd = "250000000";
const digest = `0x${"12".repeat(32)}`;
const fundingHash = "11".repeat(32);
const fundingBlock = "22".repeat(32);
const deliveryHash = "33".repeat(32);
const deliveryBlock = "44".repeat(32);
const releaseHash = "55".repeat(32);
const releaseBlock = "66".repeat(32);
const refundHash = "77".repeat(32);
const refundBlock = "88".repeat(32);

const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function decodeAccount(value: string): Uint8Array {
  let number = 0n;
  for (const character of value) number = number * 58n + BigInt(alphabet.indexOf(character));
  let hex = number.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const decoded = hex.match(/.{2}/g)?.map((part) => Number.parseInt(part, 16)) ?? [];
  let leading = 0;
  while (leading < value.length && value[leading] === "1") leading++;
  return new Uint8Array([...new Array(leading).fill(0), ...decoded]).slice(1, 33);
}

function hash(value: string) {
  return createHash("sha256").update(value).digest();
}

function u64le(value: string | number) {
  return BigInt(value).toString(16).padStart(16, "0").match(/.{2}/g)!.reverse().join("");
}

function fundedEvidence() {
  return {
    transactionHash: fundingHash,
    blockHash: fundingBlock,
    contract,
    receiveName: "pact_escrow.fund",
    eventHex: "00",
    verifiedAt: "2026-12-04T10:00:00.000Z",
  };
}

const resolved: ResolvedCis8004Agent = {
  tokenAddress: agentId,
  registryId: "ccd:4221332d34e1694168c2a0c0b3fd0f27:10082.0",
  ownerAccount: owner,
  agentWallet: wallet,
  status: "Active",
};

function makeJob(input: {
  jobId: string;
  deliveryDeadline: string;
  now: string;
}) {
  const store = new Store(":memory:");
  const repository = new SqlJobRepository(store);
  const agreement = createJobAgreement({
    jobId: input.jobId,
    buyerAccount: buyer,
    providerAgentId: agentId,
    providerOwnerAccount: owner,
    providerWallet: wallet,
    serviceDescription: "Produce a verified market research report.",
    amountAtomic: amountMicroCcd,
    asset: "CCD",
    network: "concordium-testnet",
    createdAt: "2026-12-04T08:00:00.000Z",
    fundingDeadline: "2026-12-04T09:00:00.000Z",
    deliveryDeadline: input.deliveryDeadline,
    acceptanceWindowSeconds: 3600,
  });
  repository.create(agreement);
  repository.attachOwnerAuthorization(agreement.jobId, {
    account: owner,
    agentId,
    providerWallet: wallet,
    termsHash: agreement.termsHash,
    verifiedAt: "2026-12-04T08:30:00.000Z",
    challengeId: "c".repeat(32),
  });
  repository.transition(agreement.jobId, "CREATED", {
    type: "FUND",
    at: "2026-12-04T08:45:00.000Z",
    transactionRef: fundingHash,
  }, fundedEvidence());
  let nowMs = Date.parse(input.now);
  let currentAccount = owner;
  let status: ConcordiumSubmissionStatus = {
    status: "absent",
  };
  let blockSlotTime = "2026-12-04T12:30:00.000Z";

  const auth = {
    resolve: async () => ({ account: currentAccount }),
    verifyAccountMessageWithSnapshot: async (account: string, message: string, signature: unknown) => ({
      valid: account === owner && message.includes("pact-trustbond-delivery-receipt") && Boolean(signature),
      snapshot: {
        accountAddress: Buffer.from(decodeAccount(owner)).toString("hex"),
        accountThreshold: 1,
        credentials: [{ index: 0, threshold: 1, keys: [{ index: 0, publicKey: "02".repeat(32) }] }],
      },
    }),
  } as unknown as ConcordiumJobAuth;

  const app = createJobHttpRoutes({
    store,
    principal: { resolve: async () => ({ account: currentAccount }) },
    auth,
    registry: { resolve: async () => resolved },
    escrow: { contract, schemaBase64: "c2NoZW1h" },
    chain: {
      submissionStatus: async () => status,
      genesisHash: async () => "99".repeat(32),
      blockInfo: async (blockHash) => ({
        blockHash,
        blockSlotTime,
        finalized: true,
      }),
    },
    now: () => new Date(nowMs),
  });

  return {
    store,
    repository,
    agreement,
    app,
    setAccount(account: string) { currentAccount = account; },
    setNow(value: string) { nowMs = Date.parse(value); },
    setStatus(value: ConcordiumSubmissionStatus) { status = value; },
    setBlockTime(value: string) { blockSlotTime = value; },
  };
}

function deliveredStatus(jobId: string, sender: string, deliveredAtMs: number): ConcordiumSubmissionStatus {
  const event = `01${hash(jobId).toString("hex")}${digest.slice(2)}${u64le(deliveredAtMs)}`;
  return {
    status: "finalized",
    outcome: "success",
    transactionHash: deliveryHash,
    sender,
    blockHashes: [deliveryBlock],
    trace: [{
      type: "updated",
      address: contract,
      instigator: { type: "account", address: sender },
      amount: "0",
      receiveName: "pact_escrow.deliver",
      events: [event],
    }],
  };
}

function releasedStatus(jobId: string, automatic: boolean, sender: string): ConcordiumSubmissionStatus {
  const provider = Buffer.from(decodeAccount(wallet)).toString("hex");
  const event = `02${hash(jobId).toString("hex")}${provider}${u64le(amountMicroCcd)}${automatic ? "01" : "00"}`;
  return {
    status: "finalized",
    outcome: "success",
    transactionHash: releaseHash,
    sender,
    blockHashes: [releaseBlock],
    trace: [{
      type: "updated",
      address: contract,
      instigator: { type: "account", address: sender },
      amount: "0",
      receiveName: automatic ? "pact_escrow.auto_release" : "pact_escrow.accept",
      events: [event],
    }],
  };
}

function refundedStatus(jobId: string): ConcordiumSubmissionStatus {
  const buyerBytes = Buffer.from(decodeAccount(buyer)).toString("hex");
  const event = `03${hash(jobId).toString("hex")}${buyerBytes}${u64le(amountMicroCcd)}`;
  return {
    status: "finalized",
    outcome: "success",
    transactionHash: refundHash,
    sender: buyer,
    blockHashes: [refundBlock],
    trace: [{
      type: "updated",
      address: contract,
      instigator: { type: "account", address: buyer },
      amount: "0",
      receiveName: "pact_escrow.refund_undelivered",
      events: [event],
    }],
  };
}

describe("Pact delivery, settlement, and refund APIs", () => {
  it("verifies an owner-signed delivery receipt, then verifies delivery and buyer settlement on-chain", async () => {
    const job = makeJob({
      jobId: "job_delivery_lifecycle_01",
      deliveryDeadline: "2026-12-05T12:00:00.000Z",
      now: "2026-12-04T12:00:00.000Z",
    });
    const path = `/api/jobs/${job.agreement.jobId}`;
    try {
      const challengeResponse = await job.app.request(`${path}/delivery/receipt/challenge`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ outputUri: "https://files.example.com/deliverables/report.pdf", outputDigest: digest }),
      });
      expect(challengeResponse.status).toBe(200);
      const challenge = await challengeResponse.json() as { challengeId: string; message: string };
      expect(challenge.message).toContain("pact-trustbond-delivery-receipt");

      const receiptResponse = await job.app.request(`${path}/delivery/receipt/verify`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, signature: { signature: "owner-signed" } }),
      });
      expect(receiptResponse.status).toBe(200);
      const receipt = await receiptResponse.json() as { status: string; job: { deliveryReceipt?: { outputDigest: string } } };
      expect(receipt.status).toBe("verified");
      expect(receipt.job.deliveryReceipt?.outputDigest).toBe(digest);

      const prepareDelivery = await job.app.request(`${path}/delivery/prepare`, { method: "POST" });
      expect(prepareDelivery.status).toBe(200);
      const deliveryParams = await prepareDelivery.json() as { receiveName: string; parameters: Record<string, unknown> };
      expect(deliveryParams.receiveName).toBe("pact_escrow.deliver");
      expect(deliveryParams.parameters.output_digest).toHaveLength(32);

      const deliveredAt = Date.parse("2026-12-04T12:30:00.000Z");
      job.setStatus(deliveredStatus(job.agreement.jobId, owner, deliveredAt));
      const confirmDelivery = await job.app.request(`${path}/delivery/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transactionHash: deliveryHash }),
      });
      expect(confirmDelivery.status).toBe(200);
      const delivered = await confirmDelivery.json() as { status: string; job: { status: string; acceptanceDeadline?: string } };
      expect(delivered.status).toBe("verified");
      expect(delivered.job.status).toBe("DELIVERED");
      expect(delivered.job.acceptanceDeadline).toBe("2026-12-04T13:30:00.000Z");

      job.setAccount(buyer);
      const prepareSettlement = await job.app.request(`${path}/settlement/prepare`, { method: "POST" });
      expect(prepareSettlement.status).toBe(200);
      const settlementParams = await prepareSettlement.json() as { mode: string; receiveName: string };
      expect(settlementParams.mode).toBe("accept");
      expect(settlementParams.receiveName).toBe("pact_escrow.accept");

      job.setStatus(releasedStatus(job.agreement.jobId, false, buyer));
      job.setBlockTime("2026-12-04T13:00:00.000Z");
      const confirmSettlement = await job.app.request(`${path}/settlement/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transactionHash: releaseHash, mode: "accept" }),
      });
      expect(confirmSettlement.status).toBe(200);
      const settled = await confirmSettlement.json() as { status: string; job: { status: string; settlementEvidence?: { transactionHash: string } } };
      expect(settled.status).toBe("verified");
      expect(settled.job.status).toBe("RELEASED");
      expect(settled.job.settlementEvidence?.transactionHash).toBe(releaseHash);

      const evidenceResponse = await job.app.request(`/api/evidence/${job.agreement.jobId}`);
      expect(evidenceResponse.status).toBe(200);
      const bundle = await evidenceResponse.json() as {
        schema: string;
        deliveryReceipt: { accountInfoSnapshot: { accountAddress: string } };
        settlement: { transactionHash: string };
      };
      expect(bundle.schema).toBe("pact-trustbond-evidence/v1");
      expect(bundle.deliveryReceipt.accountInfoSnapshot.accountAddress).toBe(Buffer.from(decodeAccount(owner)).toString("hex"));
      expect(bundle.settlement.transactionHash).toBe(releaseHash);
    } finally {
      job.store.close();
    }
  });

  it("uses the contract's timeout-release path after the acceptance deadline", async () => {
    const job = makeJob({
      jobId: "job_auto_release_01",
      deliveryDeadline: "2026-12-05T12:00:00.000Z",
      now: "2026-12-04T14:00:00.000Z",
    });
    try {
      const deliveredAt = Date.parse("2026-12-04T12:30:00.000Z");
      job.repository.transition(job.agreement.jobId, "FUNDED", {
        type: "DELIVER",
        at: new Date(deliveredAt).toISOString(),
        outputDigest: digest,
      }, {
        transactionHash: deliveryHash,
        blockHash: deliveryBlock,
        contract,
        receiveName: "pact_escrow.deliver",
        eventHex: "01",
        verifiedAt: "2026-12-04T12:31:00.000Z",
      });
      const path = `/api/jobs/${job.agreement.jobId}`;
      const prepared = await job.app.request(`${path}/settlement/prepare`, { method: "POST" });
      expect(prepared.status).toBe(200);
      const params = await prepared.json() as { mode: string; receiveName: string };
      expect(params.mode).toBe("auto_release");
      expect(params.receiveName).toBe("pact_escrow.auto_release");

      job.setAccount(owner);
      job.setStatus(releasedStatus(job.agreement.jobId, true, owner));
      job.setBlockTime("2026-12-04T13:31:00.000Z");
      const response = await job.app.request(`${path}/settlement/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transactionHash: releaseHash, mode: "auto_release" }),
      });
      expect(response.status).toBe(200);
      const result = await response.json() as { job: { status: string } };
      expect(result.job.status).toBe("RELEASED");
    } finally {
      job.store.close();
    }
  });

  it("refunds an undelivered job only after the chain deadline and to the buyer", async () => {
    const job = makeJob({
      jobId: "job_refund_01",
      deliveryDeadline: "2026-12-04T11:00:00.000Z",
      now: "2026-12-04T12:00:00.000Z",
    });
    job.setAccount(buyer);
    try {
      const path = `/api/jobs/${job.agreement.jobId}`;
      const prepared = await job.app.request(`${path}/refund/prepare`, { method: "POST" });
      expect(prepared.status).toBe(200);
      const params = await prepared.json() as { receiveName: string };
      expect(params.receiveName).toBe("pact_escrow.refund_undelivered");

      job.setStatus(refundedStatus(job.agreement.jobId));
      job.setBlockTime("2026-12-04T11:01:00.000Z");
      const response = await job.app.request(`${path}/refund/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transactionHash: refundHash }),
      });
      expect(response.status).toBe(200);
      const result = await response.json() as { job: { status: string; refundEvidence?: { transactionHash: string } } };
      expect(result.job.status).toBe("REFUNDED");
      expect(result.job.refundEvidence?.transactionHash).toBe(refundHash);

      const evidenceResponse = await job.app.request(`/api/evidence/${job.agreement.jobId}`);
      expect(evidenceResponse.status).toBe(200);
      const bundle = await evidenceResponse.json() as {
        deliveryReceipt: null;
        delivery: null;
        refund: { transactionHash: string };
      };
      expect(bundle.deliveryReceipt).toBeNull();
      expect(bundle.delivery).toBeNull();
      expect(bundle.refund.transactionHash).toBe(refundHash);
    } finally {
      job.store.close();
    }
  });
});
