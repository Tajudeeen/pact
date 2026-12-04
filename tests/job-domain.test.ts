import { describe, expect, it } from "vitest";
import {
  createJobAgreement,
  createJobRecord,
  JobTransitionError,
  transitionJob,
  type JobRecord,
} from "../server/jobs/domain";

const agreementInput = {
  jobId: "job_test_0001",
  buyerAccount: "buyer-account",
  providerAgentId: "123456789ABCDEFGHJKLMNPQRSTUVWXYZ",
  providerOwnerAccount: "owner-account",
  providerWallet: "provider-wallet",
  serviceDescription: "Generate a verified market research report.",
  amountAtomic: "250000000",
  asset: "CCD" as const,
  network: "concordium-testnet" as const,
  createdAt: "2026-12-04T10:00:00.000Z",
  fundingDeadline: "2026-12-04T11:00:00.000Z",
  deliveryDeadline: "2026-12-05T10:00:00.000Z",
  acceptanceWindowSeconds: 3600,
};

function newJob(): JobRecord {
  return createJobRecord(createJobAgreement(agreementInput));
}

describe("job agreement", () => {
  it("hashes immutable terms deterministically", () => {
    const first = createJobAgreement(agreementInput);
    const second = createJobAgreement({ ...agreementInput });
    expect(first.termsHash).toBe(second.termsHash);
    expect(first.termsHash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("rejects deadlines in the wrong order", () => {
    expect(() => createJobAgreement({
      ...agreementInput,
      deliveryDeadline: "2026-12-04T10:30:00.000Z",
    })).toThrow();
  });

  it("rejects amounts larger than Concordium's u64 microCCD range", () => {
    expect(() => createJobAgreement({
      ...agreementInput,
      amountAtomic: "18446744073709551616",
    })).toThrow(/u64 microccd limit/i);
  });

  it("rejects unknown agreement fields", () => {
    expect(() => createJobAgreement({ ...agreementInput, arbitraryPayout: "yes" })).toThrow();
  });
});

describe("job state machine", () => {
  it("requires funding before delivery and acceptance before manual release", () => {
    const job = newJob();
    expect(() => transitionJob(job, {
      type: "DELIVER",
      at: "2026-12-04T10:10:00.000Z",
      outputDigest: `0x${"a".repeat(64)}`,
    })).toThrow(JobTransitionError);

    const funded = transitionJob(job, {
      type: "FUND",
      at: "2026-12-04T10:10:00.000Z",
      transactionRef: "funding-tx-0001",
    });
    const delivered = transitionJob(funded, {
      type: "DELIVER",
      at: "2026-12-04T12:00:00.000Z",
      outputDigest: `0x${"a".repeat(64)}`,
    });
    expect(() => transitionJob(delivered, {
      type: "RELEASE",
      at: "2026-12-04T12:01:00.000Z",
      transactionRef: "release-tx-0001",
    })).toThrow(JobTransitionError);

    const accepted = transitionJob(delivered, {
      type: "ACCEPT",
      at: "2026-12-04T12:30:00.000Z",
    });
    const released = transitionJob(accepted, {
      type: "RELEASE",
      at: "2026-12-04T12:31:00.000Z",
      transactionRef: "release-tx-0001",
    });
    expect(released.status).toBe("RELEASED");
    expect(released.events.map((event) => event.to)).toEqual(["FUNDED", "DELIVERED", "ACCEPTED", "RELEASED"]);
  });

  it("supports automatic release only after the acceptance window", () => {
    const funded = transitionJob(newJob(), {
      type: "FUND",
      at: "2026-12-04T10:10:00.000Z",
      transactionRef: "funding-tx-0001",
    });
    const delivered = transitionJob(funded, {
      type: "DELIVER",
      at: "2026-12-04T12:00:00.000Z",
      outputDigest: `0x${"b".repeat(64)}`,
    });
    expect(() => transitionJob(delivered, {
      type: "AUTO_RELEASE",
      at: "2026-12-04T12:30:00.000Z",
      transactionRef: "release-tx-0002",
    })).toThrow(/acceptance window is still open/i);
    const released = transitionJob(delivered, {
      type: "AUTO_RELEASE",
      at: "2026-12-04T13:00:01.000Z",
      transactionRef: "release-tx-0002",
    });
    expect(released.status).toBe("RELEASED");
    expect(released.events[2]?.type).toBe("AUTO_RELEASED");
  });

  it("allows refund only after the delivery deadline and through a refundable state", () => {
    const funded = transitionJob(newJob(), {
      type: "FUND",
      at: "2026-12-04T10:10:00.000Z",
      transactionRef: "funding-tx-0001",
    });
    expect(() => transitionJob(funded, {
      type: "MARK_REFUNDABLE",
      at: "2026-12-04T12:00:00.000Z",
    })).toThrow(/deadline has not passed/i);
    const refundable = transitionJob(funded, {
      type: "MARK_REFUNDABLE",
      at: "2026-12-05T10:00:01.000Z",
    });
    const refunded = transitionJob(refundable, {
      type: "REFUND",
      at: "2026-12-05T10:01:00.000Z",
      transactionRef: "refund-tx-0001",
    });
    expect(refunded.status).toBe("REFUNDED");
  });

  it("does not mutate the previous record during transitions", () => {
    const original = newJob();
    const funded = transitionJob(original, {
      type: "FUND",
      at: "2026-12-04T10:10:00.000Z",
      transactionRef: "funding-tx-0001",
    });
    expect(original.status).toBe("CREATED");
    expect(original.events).toHaveLength(0);
    expect(funded.events).toHaveLength(1);
  });

  it("rejects funding after the funding deadline", () => {
    expect(() => transitionJob(newJob(), {
      type: "FUND",
      at: "2026-12-04T11:00:01.000Z",
      transactionRef: "late-funding-tx",
    })).toThrow(/funding deadline has passed/i);
  });
});
