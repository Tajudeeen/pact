import { afterEach, describe, expect, it } from "vitest";
import { Store } from "../server/store";
import { createJobAgreement } from "../server/jobs/domain";
import { JobRepositoryConflict, SqlJobRepository } from "../server/jobs/repository";

const input = {
  jobId: "job_repo_0001",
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

const evidence = {
  transactionHash: "a".repeat(64),
  blockHash: "b".repeat(64),
  contract: { index: "100", subindex: "0" },
  receiveName: "pact_escrow.fund",
  eventHex: "00",
  verifiedAt: "2026-12-04T10:10:01.000Z",
};

describe("SqlJobRepository", () => {
  let store: Store | undefined;
  afterEach(() => {
    store?.close();
    store = undefined;
  });

  it("persists jobs and indexes them by buyer and provider", () => {
    store = new Store(":memory:");
    const repository = new SqlJobRepository(store);
    const agreement = createJobAgreement(input);
    const created = repository.create(agreement);

    expect(repository.get(agreement.jobId)?.agreement.termsHash).toBe(agreement.termsHash);
    expect(repository.listForBuyer(input.buyerAccount)).toHaveLength(1);
    expect(repository.listForProvider(input.providerAgentId)).toHaveLength(1);
    expect(created.status).toBe("CREATED");
  });

  it("lists only jobs with pending chain submissions for alarm reconciliation", () => {
    store = new Store(":memory:");
    const repository = new SqlJobRepository(store);
    const agreement = createJobAgreement(input);
    const unrelated = createJobAgreement({ ...input, jobId: "job_repo_no_pending" });
    repository.create(agreement);
    repository.create(unrelated);

    expect(repository.listPendingSubmissions()).toHaveLength(0);
    repository.attachFundingSubmission(agreement.jobId, evidence.transactionHash, "2026-12-04T10:10:00.000Z");
    expect(repository.listPendingSubmissions(1)).toMatchObject([{
      agreement: { jobId: agreement.jobId },
      status: "CREATED",
      fundingSubmission: { transactionHash: evidence.transactionHash },
    }]);

    repository.clearFundingSubmission(agreement.jobId, evidence.transactionHash, "2026-12-04T10:11:00.000Z");
    expect(repository.listPendingSubmissions()).toHaveLength(0);
  });

  it("uses expected-state compare-and-set for transitions", () => {
    store = new Store(":memory:");
    const repository = new SqlJobRepository(store);
    const agreement = createJobAgreement(input);
    repository.create(agreement);

    expect(() => repository.transition(agreement.jobId, "CREATED", {
      type: "FUND",
      at: "2026-12-04T10:10:00.000Z",
      transactionRef: evidence.transactionHash,
    })).toThrow(/finalized.*verified Concordium transaction/i);

    repository.attachFundingSubmission(agreement.jobId, "a".repeat(64), "2026-12-04T10:10:00.000Z");
    const funded = repository.transition(agreement.jobId, "CREATED", {
      type: "FUND",
      at: "2026-12-04T10:10:00.000Z",
      transactionRef: evidence.transactionHash,
    }, evidence);
    expect(funded.status).toBe("FUNDED");

    expect(() => repository.transition(agreement.jobId, "CREATED", {
      type: "FUND",
      at: "2026-12-04T10:11:00.000Z",
      transactionRef: "funding-tx-0002",
    }, evidence)).toThrow(JobRepositoryConflict);

    expect(repository.get(agreement.jobId)?.status).toBe("FUNDED");
    expect(repository.get(agreement.jobId)?.fundingEvidence?.transactionHash).toBe(evidence.transactionHash);
  });

  it("migrates legacy accepted and refundable states to chain-backed lifecycle states", () => {
    store = new Store(":memory:");
    const repository = new SqlJobRepository(store);
    const acceptedAgreement = createJobAgreement({ ...input, jobId: "job_legacy_accepted" });
    const refundableAgreement = createJobAgreement({ ...input, jobId: "job_legacy_refundable" });
    repository.create(acceptedAgreement);
    repository.create(refundableAgreement);

    const accepted = { ...repository.get(acceptedAgreement.jobId)!, status: "ACCEPTED", acceptedAt: "2026-12-04T10:30:00.000Z" };
    const refundable = { ...repository.get(refundableAgreement.jobId)!, status: "REFUNDABLE", refundableAt: "2026-12-05T10:00:01.000Z" };
    store.db.prepare("UPDATE pact_jobs SET status='ACCEPTED', state_json=? WHERE job_id=?")
      .run(JSON.stringify(accepted), acceptedAgreement.jobId);
    store.db.prepare("UPDATE pact_jobs SET status='REFUNDABLE', state_json=? WHERE job_id=?")
      .run(JSON.stringify(refundable), refundableAgreement.jobId);

    const migrated = new SqlJobRepository(store);
    expect(migrated.get(acceptedAgreement.jobId)?.status).toBe("DELIVERED");
    expect(migrated.get(refundableAgreement.jobId)?.status).toBe("FUNDED");
    expect((migrated.get(acceptedAgreement.jobId) as unknown as Record<string, unknown>).acceptedAt).toBeUndefined();
    expect((migrated.get(refundableAgreement.jobId) as unknown as Record<string, unknown>).refundableAt).toBeUndefined();
  });

  it("rolls back invalid transitions without changing stored state", () => {
    store = new Store(":memory:");
    const repository = new SqlJobRepository(store);
    const agreement = createJobAgreement(input);
    repository.create(agreement);

    expect(() => repository.transition(agreement.jobId, "CREATED", {
      type: "DELIVER",
      at: "2026-12-04T10:10:00.000Z",
      outputDigest: `0x${"a".repeat(64)}`,
    })).toThrow();
    expect(repository.get(agreement.jobId)?.status).toBe("CREATED");
  });
});
