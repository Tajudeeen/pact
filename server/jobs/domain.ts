import { createHash } from "node:crypto";
import { z } from "zod";

const isoDate = z.string().refine((value) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)), {
  message: "Expected a valid ISO-8601 timestamp.",
});
const atomicAmount = z.string()
  .regex(/^[1-9][0-9]{0,19}$/, "Amount must be a positive atomic-unit integer.")
  .refine((value) => value.length < 20 || value <= "18446744073709551615", "Amount exceeds Concordium's u64 microCCD limit.");
const digest = z.string().regex(/^0x[0-9a-fA-F]{64}$/, "Expected a 32-byte hex digest.");

export const jobAgreementInputSchema = z.object({
  jobId: z.string().min(8).max(100).regex(/^[a-zA-Z0-9_-]+$/),
  buyerAccount: z.string().min(1).max(160),
  providerAgentId: z.string().min(20).max(160),
  providerOwnerAccount: z.string().min(1).max(160),
  providerWallet: z.string().min(1).max(160),
  serviceDescription: z.string().trim().min(10).max(2000),
  amountAtomic: atomicAmount,
  asset: z.literal("CCD"),
  network: z.literal("concordium-testnet"),
  createdAt: isoDate,
  fundingDeadline: isoDate,
  deliveryDeadline: isoDate,
  acceptanceWindowSeconds: z.number().int().min(60).max(604800),
}).strict().superRefine((value, context) => {
  const created = Date.parse(value.createdAt);
  const funding = Date.parse(value.fundingDeadline);
  const delivery = Date.parse(value.deliveryDeadline);
  if (funding <= created) {
    context.addIssue({ code: "custom", path: ["fundingDeadline"], message: "Funding deadline must be after agreement creation." });
  }
  if (delivery <= funding) {
    context.addIssue({ code: "custom", path: ["deliveryDeadline"], message: "Delivery deadline must be after the funding deadline." });
  }
});

export type JobAgreementInput = z.infer<typeof jobAgreementInputSchema>;
export type JobStatus = "CREATED" | "FUNDED" | "DELIVERED" | "RELEASED" | "REFUNDED";

export interface JobAgreement extends JobAgreementInput {
  termsHash: `0x${string}`;
}

export interface JobEvent {
  type: "FUNDED" | "DELIVERED" | "RELEASED" | "AUTO_RELEASED" | "REFUNDED";
  from: JobStatus;
  to: JobStatus;
  at: string;
  reference?: string;
}

export interface JobChainEvidence {
  transactionHash: string;
  blockHash: string;
  contract: { index: string; subindex: string };
  receiveName: string;
  eventHex: string;
  verifiedAt: string;
}

export interface JobDeliveryReceipt {
  version: 1;
  challengeId: string;
  message: string;
  signature: unknown;
  outputUri: string;
  outputDigest: string;
  providerOwnerAccount: string;
  signedAt: string;
  accountInfoSnapshot: {
    accountAddress: string;
    accountThreshold: number;
    credentials: Array<{
      index: number;
      threshold: number;
      keys: Array<{ index: number; publicKey: string }>;
    }>;
  };
}

export interface JobRecord {
  agreement: JobAgreement;
  status: JobStatus;
  createdAt: string;
  fundedAt?: string;
  deliveredAt?: string;
  acceptanceDeadline?: string;
  releasedAt?: string;
  refundedAt?: string;
  deliveryDigest?: `0x${string}`;
  events: JobEvent[];
  fundingSubmission?: { transactionHash: string; submittedAt: string };
  fundingEvidence?: JobChainEvidence;
  deliverySubmission?: { transactionHash: string; submittedAt: string };
  deliveryReceipt?: JobDeliveryReceipt;
  deliveryEvidence?: JobChainEvidence;
  settlementSubmission?: { transactionHash: string; submittedAt: string; mode: "accept" | "auto_release" };
  settlementEvidence?: JobChainEvidence;
  refundSubmission?: { transactionHash: string; submittedAt: string };
  refundEvidence?: JobChainEvidence;
  ownerAuthorization?: {
    account: string;
    agentId: string;
    providerWallet: string;
    termsHash: string;
    verifiedAt: string;
    challengeId: string;
  };
}

export function createJobAgreement(input: unknown): JobAgreement {
  const parsed = jobAgreementInputSchema.parse(input);
  // An ordered tuple makes the hash independent of object property ordering.
  const canonicalTerms = JSON.stringify([
    parsed.jobId,
    parsed.buyerAccount,
    parsed.providerAgentId,
    parsed.providerOwnerAccount,
    parsed.providerWallet,
    parsed.serviceDescription,
    parsed.amountAtomic,
    parsed.asset,
    parsed.network,
    parsed.createdAt,
    parsed.fundingDeadline,
    parsed.deliveryDeadline,
    parsed.acceptanceWindowSeconds,
  ]);
  const termsHash = `0x${createHash("sha256").update(canonicalTerms, "utf8").digest("hex")}` as const;
  return Object.freeze({ ...parsed, termsHash });
}

export function createJobRecord(agreement: JobAgreement): JobRecord {
  return {
    agreement,
    status: "CREATED",
    createdAt: agreement.createdAt,
    events: [],
  };
}

export type JobCommand =
  | { type: "FUND"; at: string; transactionRef: string }
  | { type: "DELIVER"; at: string; outputDigest: string }
  | { type: "RELEASE"; at: string; transactionRef: string }
  | { type: "AUTO_RELEASE"; at: string; transactionRef: string }
  | { type: "REFUND"; at: string; transactionRef: string };

export class JobTransitionError extends Error {
  constructor(
    readonly code: "INVALID_TRANSITION" | "DEADLINE_PASSED" | "DEADLINE_NOT_REACHED" | "INVALID_EVIDENCE",
    message: string,
  ) {
    super(message);
    this.name = "JobTransitionError";
  }
}

function requireReference(value: string): string {
  const reference = value.trim();
  if (reference.length < 8 || reference.length > 200) {
    throw new JobTransitionError("INVALID_EVIDENCE", "A valid chain transaction reference is required.");
  }
  return reference;
}

function requireTime(value: string): number {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) {
    throw new JobTransitionError("INVALID_EVIDENCE", "A valid event timestamp is required.");
  }
  return time;
}

export function transitionJob(record: JobRecord, command: JobCommand): JobRecord {
  const now = requireTime(command.at);
  const previousEvent = record.events.at(-1);
  if (previousEvent && now < Date.parse(previousEvent.at)) {
    throw new JobTransitionError("INVALID_EVIDENCE", "Job events must be chronological.");
  }
  const next: JobRecord = { ...record, events: [...record.events] };
  const transition = (type: JobEvent["type"], to: JobStatus, reference?: string) => {
    next.events.push({ type, from: record.status, to, at: command.at, ...(reference ? { reference } : {}) });
    next.status = to;
    return next;
  };

  switch (command.type) {
    case "FUND": {
      if (record.status !== "CREATED") throw new JobTransitionError("INVALID_TRANSITION", "Only a created job can be funded.");
      if (now > Date.parse(record.agreement.fundingDeadline)) throw new JobTransitionError("DEADLINE_PASSED", "The funding deadline has passed.");
      const reference = requireReference(command.transactionRef);
      next.fundedAt = command.at;
      return transition("FUNDED", "FUNDED", reference);
    }
    case "DELIVER": {
      if (record.status !== "FUNDED") throw new JobTransitionError("INVALID_TRANSITION", "Only a funded job can receive delivery.");
      if (now > Date.parse(record.agreement.deliveryDeadline)) throw new JobTransitionError("DEADLINE_PASSED", "The delivery deadline has passed.");
      const parsedDigest = digest.safeParse(command.outputDigest);
      if (!parsedDigest.success) throw new JobTransitionError("INVALID_EVIDENCE", "Delivery must include a 32-byte output digest.");
      next.deliveredAt = command.at;
      next.acceptanceDeadline = new Date(now + record.agreement.acceptanceWindowSeconds * 1000).toISOString();
      next.deliveryDigest = parsedDigest.data as `0x${string}`;
      return transition("DELIVERED", "DELIVERED", parsedDigest.data);
    }
    case "RELEASE": {
      if (record.status !== "DELIVERED" || !record.acceptanceDeadline) throw new JobTransitionError("INVALID_TRANSITION", "Only a delivered job can be accepted and released.");
      if (now > Date.parse(record.acceptanceDeadline)) throw new JobTransitionError("DEADLINE_PASSED", "The acceptance window has closed. Use automatic release instead.");
      const reference = requireReference(command.transactionRef);
      next.releasedAt = command.at;
      return transition("RELEASED", "RELEASED", reference);
    }
    case "AUTO_RELEASE": {
      if (record.status !== "DELIVERED" || !record.acceptanceDeadline) throw new JobTransitionError("INVALID_TRANSITION", "Only a delivered job can enter automatic release.");
      if (now <= Date.parse(record.acceptanceDeadline)) throw new JobTransitionError("DEADLINE_NOT_REACHED", "The acceptance window is still open.");
      const reference = requireReference(command.transactionRef);
      next.releasedAt = command.at;
      return transition("AUTO_RELEASED", "RELEASED", reference);
    }
    case "REFUND": {
      if (record.status !== "FUNDED") throw new JobTransitionError("INVALID_TRANSITION", "Only a funded job without delivery can be refunded.");
      if (now <= Date.parse(record.agreement.deliveryDeadline)) throw new JobTransitionError("DEADLINE_NOT_REACHED", "The delivery deadline has not passed.");
      const reference = requireReference(command.transactionRef);
      next.refundedAt = command.at;
      return transition("REFUNDED", "REFUNDED", reference);
    }
  }
}
