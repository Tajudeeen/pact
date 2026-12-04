import { afterEach, describe, expect, it } from "vitest";
import { Store } from "../server/store";
import { createJobAgreement } from "../server/jobs/domain";
import { SqlJobRepository } from "../server/jobs/repository";
import { reconcilePendingJobSubmissions } from "../server/jobs/reconciliation";

const agreementInput = {
  jobId: "job_reconcile_0001",
  buyerAccount: "buyer-account",
  providerAgentId: "123456789ABCDEFGHJKLMNPQRSTUVWXYZ",
  providerOwnerAccount: "owner-account",
  providerWallet: "provider-wallet",
  serviceDescription: "Produce a verified market research report.",
  amountAtomic: "250000000",
  asset: "CCD" as const,
  network: "concordium-testnet" as const,
  createdAt: "2026-12-04T10:00:00.000Z",
  fundingDeadline: "2026-12-04T11:00:00.000Z",
  deliveryDeadline: "2026-12-05T10:00:00.000Z",
  acceptanceWindowSeconds: 3600,
};

const transactionHash = "a".repeat(64);
const contract = { index: "100", subindex: "0" };

describe("durable Pact job reconciliation", () => {
  let store: Store | undefined;
  afterEach(() => {
    store?.close();
    store = undefined;
  });

  function setup() {
    store = new Store(":memory:");
    const repository = new SqlJobRepository(store);
    const agreement = createJobAgreement(agreementInput);
    repository.create(agreement);
    repository.attachFundingSubmission(
      agreement.jobId,
      transactionHash,
      "2026-12-04T10:10:00.000Z",
    );
    return { repository, agreement };
  }

  it("leaves a received transaction pending until Concordium finalizes it", async () => {
    const { repository, agreement } = setup();
    const result = await reconcilePendingJobSubmissions(
      repository,
      {
        submissionStatus: async () => ({ status: "received", transactionHash }),
        blockInfo: async (blockHash) => ({
          blockHash,
          blockSlotTime: "2026-12-04T10:11:00.000Z",
          finalized: true,
        }),
      },
      contract,
      () => new Date("2026-12-04T10:12:00.000Z"),
    );

    expect(result).toMatchObject({ inspected: 1, reconciled: 0, rejected: 0, deferred: 1 });
    expect(repository.get(agreement.jobId)?.status).toBe("CREATED");
    expect(repository.get(agreement.jobId)?.fundingSubmission?.transactionHash).toBe(transactionHash);
  });

  it("clears a definitively rejected transaction without changing job state", async () => {
    const { repository, agreement } = setup();
    const result = await reconcilePendingJobSubmissions(
      repository,
      {
        submissionStatus: async () => ({
          status: "finalized",
          outcome: "reject",
          transactionHash,
        }),
        blockInfo: async (blockHash) => ({
          blockHash,
          blockSlotTime: "2026-12-04T10:11:00.000Z",
          finalized: true,
        }),
      },
      contract,
      () => new Date("2026-12-04T10:12:00.000Z"),
    );

    expect(result).toMatchObject({ inspected: 1, reconciled: 0, rejected: 1, deferred: 0 });
    expect(repository.get(agreement.jobId)?.status).toBe("CREATED");
    expect(repository.get(agreement.jobId)?.fundingSubmission).toBeUndefined();
  });

  it("refuses a finalized response whose hash differs from the stored submission", async () => {
    const { repository, agreement } = setup();
    const result = await reconcilePendingJobSubmissions(
      repository,
      {
        submissionStatus: async () => ({
          status: "finalized",
          outcome: "reject",
          transactionHash: "b".repeat(64),
        }),
        blockInfo: async (blockHash) => ({
          blockHash,
          blockSlotTime: "2026-12-04T10:11:00.000Z",
          finalized: true,
        }),
      },
      contract,
    );

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.message).toContain("different from the pending job reference");
    expect(repository.get(agreement.jobId)?.fundingSubmission?.transactionHash).toBe(transactionHash);
  });
});
