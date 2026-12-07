import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Store } from "../server/store";
import { createJobAgreement } from "../server/jobs/domain";
import { SqlJobRepository } from "../server/jobs/repository";
import { createJobHttpRoutes } from "../server/jobs/http";
import type { ResolvedCis8004Agent } from "../server/access/agent-registry-binding";
import type { ConcordiumSubmissionStatus } from "../server/jobs/concordium-chain";

const buyer = "2xBpaHottqhwFZURMZW4uZduQvpxNDSy46iXMYs9kceNGaPpZX";
const owner = "2zQ3HVh7Ef6wQTJzEG1dqNwquVNUg5Js8EkvNrhwEevjL3kQoh";
const wallet = "2xdTv8awN1BjgYEw8W1BVXVtiEwG2b29U8KoZQqJrDuEqddseE";
const agentId = wallet;
const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const txHash = "aa".repeat(32);
const blockHash = "bb".repeat(32);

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

function eventHex(jobId: string, termsHash: string, amount: string) {
  const amountBigEndian = BigInt(amount).toString(16).padStart(16, "0");
  const amountLittleEndian = amountBigEndian.match(/.{2}/g)!.reverse().join("");
  const parts = [
    Buffer.from([0]),
    hash(jobId),
    Buffer.from(termsHash.slice(2), "hex"),
    hash(agentId),
    Buffer.from(decodeAccount(buyer)),
    Buffer.from(decodeAccount(wallet)),
    Buffer.from(decodeAccount(owner)),
    Buffer.from(amountLittleEndian, "hex"),
  ];
  return Buffer.concat(parts).toString("hex");
}

const resolved: ResolvedCis8004Agent = {
  tokenAddress: agentId,
  registryId: "ccd:4221332d34e1694168c2a0c0b3fd0f27:10082.0",
  ownerAccount: owner,
  agentWallet: wallet,
  status: "Active",
};

describe("TrustBond escrow funding API", () => {
  it("prepares only the immutable job terms and advances only after a finalized matching chain event", async () => {
    const store = new Store(":memory:");
    const agreement = createJobAgreement({
      jobId: "job_funding_test_01",
      buyerAccount: buyer,
      providerAgentId: agentId,
      providerOwnerAccount: owner,
      providerWallet: wallet,
      serviceDescription: "Produce a verified market research report.",
      amountAtomic: "250000000",
      asset: "CCD",
      network: "concordium-testnet",
      createdAt: "2026-12-04T10:00:00.000Z",
      fundingDeadline: "2026-12-04T13:00:00.000Z",
      deliveryDeadline: "2026-12-05T12:00:00.000Z",
      acceptanceWindowSeconds: 3600,
    });
    const repository = new SqlJobRepository(store);
    repository.create(agreement);
    repository.attachOwnerAuthorization(agreement.jobId, {
      account: owner,
      agentId,
      providerWallet: wallet,
      termsHash: agreement.termsHash,
      verifiedAt: "2026-12-04T11:00:00.000Z",
      challengeId: "c".repeat(32),
    });

    const status: ConcordiumSubmissionStatus = {
      status: "finalized",
      outcome: "success",
      transactionHash: txHash,
      sender: buyer,
      blockHashes: [blockHash],
      trace: [{
        type: "updated",
        address: { index: "100", subindex: "0" },
        instigator: { type: "account", address: buyer },
        amount: agreement.amountAtomic,
        receiveName: "pact_escrow.fund",
        events: [eventHex(agreement.jobId, agreement.termsHash, agreement.amountAtomic)],
      }],
    };

    const app = createJobHttpRoutes({
      store,
      principal: { resolve: async () => ({ account: buyer }) },
      registry: { resolve: async () => resolved },
      escrow: { contract: { index: "100", subindex: "0" }, schemaBase64: "c2NoZW1h" },
      chain: {
        submissionStatus: async () => status,
        blockInfo: async (blockHash) => ({
          blockHash,
          blockSlotTime: "2026-12-04T12:30:00.000Z",
          finalized: true,
        }),
      },
      now: () => new Date("2026-12-04T12:00:00.000Z"),
    });

    try {
      const preparedResponse = await app.request(`/api/jobs/${agreement.jobId}/funding/prepare`, { method: "POST" });
      expect(preparedResponse.status).toBe(200);
      const prepared = await preparedResponse.json() as {
        amountMicroCcd: string;
        parameters: Record<string, unknown>;
      };
      expect(prepared.amountMicroCcd).toBe("250000000");
      expect(prepared.parameters.provider).toBe(wallet);
      expect(prepared.parameters.provider_owner).toBe(owner);
      expect(prepared.parameters.job_id).toHaveLength(32);

      const confirmPath = `/api/jobs/${agreement.jobId}/funding/confirm`;
      const request = {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transactionHash: txHash }),
      };
      const [confirmResponse, concurrentResponse] = await Promise.all([
        app.request(confirmPath, request),
        app.request(confirmPath, request),
      ]);
      expect(confirmResponse.status).toBe(200);
      expect(concurrentResponse.status).toBe(200);
      const confirmed = await confirmResponse.json() as {
        status: string;
        job: { status: string; fundingEvidence?: { transactionHash: string; blockHash: string } };
      };
      expect(confirmed.status).toBe("verified");
      expect(confirmed.job.status).toBe("FUNDED");
      expect(confirmed.job.fundingEvidence?.transactionHash).toBe(txHash);
      expect(confirmed.job.fundingEvidence?.blockHash).toBe(blockHash);
      expect(await concurrentResponse.json()).toEqual(confirmed);
      const retry = await app.request(confirmPath, request);
      expect(retry.status).toBe(200);
      expect(await retry.json()).toEqual(confirmed);
      const differentHash = await app.request(confirmPath, {
        ...request,
        body: JSON.stringify({ transactionHash: "cc".repeat(32) }),
      });
      expect(differentHash.status).toBe(409);
    } finally {
      store.close();
    }
  });

  it("retains a briefly unindexed submission, then clears it if Concordium never sees it", async () => {
    const store = new Store(":memory:");
    let nowMs = Date.parse("2026-12-04T12:00:00.000Z");
    const agreement = createJobAgreement({
      jobId: "job_funding_absent_01",
      buyerAccount: buyer,
      providerAgentId: agentId,
      providerOwnerAccount: owner,
      providerWallet: wallet,
      serviceDescription: "Produce a verified market research report.",
      amountAtomic: "250000000",
      asset: "CCD",
      network: "concordium-testnet",
      createdAt: "2026-12-04T10:00:00.000Z",
      fundingDeadline: "2026-12-04T13:00:00.000Z",
      deliveryDeadline: "2026-12-05T12:00:00.000Z",
      acceptanceWindowSeconds: 3600,
    });
    const repository = new SqlJobRepository(store);
    repository.create(agreement);
    repository.attachOwnerAuthorization(agreement.jobId, {
      account: owner,
      agentId,
      providerWallet: wallet,
      termsHash: agreement.termsHash,
      verifiedAt: "2026-12-04T11:00:00.000Z",
      challengeId: "e".repeat(32),
    });
    const app = createJobHttpRoutes({
      store,
      principal: { resolve: async () => ({ account: buyer }) },
      registry: { resolve: async () => resolved },
      escrow: { contract: { index: "100", subindex: "0" }, schemaBase64: "c2NoZW1h" },
      chain: {
        submissionStatus: async () => ({ status: "absent" }),
        blockInfo: async (blockHash) => ({
          blockHash,
          blockSlotTime: "2026-12-04T12:30:00.000Z",
          finalized: true,
        }),
      },
      now: () => new Date(nowMs),
    });
    try {
      const path = `/api/jobs/${agreement.jobId}/funding/confirm`;
      const init = {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transactionHash: txHash }),
      };
      const first = await app.request(path, init);
      expect(first.status).toBe(202);
      expect(repository.get(agreement.jobId)?.fundingSubmission?.transactionHash).toBe(txHash);

      nowMs += 121_000;
      const second = await app.request(path, init);
      expect(second.status).toBe(409);
      expect(repository.get(agreement.jobId)?.fundingSubmission).toBeUndefined();
      expect(repository.get(agreement.jobId)?.status).toBe("CREATED");
    } finally {
      store.close();
    }
  });

  it("keeps a submitted but unfinalized transaction out of the funded state", async () => {
    const store = new Store(":memory:");
    const agreement = createJobAgreement({
      jobId: "job_funding_pending_01",
      buyerAccount: buyer,
      providerAgentId: agentId,
      providerOwnerAccount: owner,
      providerWallet: wallet,
      serviceDescription: "Produce a verified market research report.",
      amountAtomic: "250000000",
      asset: "CCD",
      network: "concordium-testnet",
      createdAt: "2026-12-04T10:00:00.000Z",
      fundingDeadline: "2026-12-04T13:00:00.000Z",
      deliveryDeadline: "2026-12-05T12:00:00.000Z",
      acceptanceWindowSeconds: 3600,
    });
    const repository = new SqlJobRepository(store);
    repository.create(agreement);
    repository.attachOwnerAuthorization(agreement.jobId, {
      account: owner,
      agentId,
      providerWallet: wallet,
      termsHash: agreement.termsHash,
      verifiedAt: "2026-12-04T11:00:00.000Z",
      challengeId: "d".repeat(32),
    });
    const app = createJobHttpRoutes({
      store,
      principal: { resolve: async () => ({ account: buyer }) },
      registry: { resolve: async () => resolved },
      escrow: { contract: { index: "100", subindex: "0" }, schemaBase64: "c2NoZW1h" },
      chain: {
        submissionStatus: async () => ({ status: "committed", outcome: "success" }),
        blockInfo: async (blockHash) => ({
          blockHash,
          blockSlotTime: "2026-12-04T12:30:00.000Z",
          finalized: true,
        }),
      },
      now: () => new Date("2026-12-04T12:00:00.000Z"),
    });
    try {
      const response = await app.request(`/api/jobs/${agreement.jobId}/funding/confirm`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ transactionHash: txHash }),
      });
      expect(response.status).toBe(202);
      const result = await response.json() as { status: string; job: { status: string; fundingSubmission?: { transactionHash: string } } };
      expect(result.status).toBe("pending");
      expect(result.job.status).toBe("CREATED");
      expect(result.job.fundingSubmission?.transactionHash).toBe(txHash);
    } finally {
      store.close();
    }
  });
});
