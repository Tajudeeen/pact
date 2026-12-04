import {
  verifyDeliveredSubmission,
  verifyFundedSubmission,
  verifyRefundedSubmission,
  verifyReleasedSubmission,
  type ConcordiumContractAddress,
  type ConcordiumSubmissionStatus,
} from "./concordium-chain";
import type { JobRecord } from "./domain";
import { SqlJobRepository } from "./repository";

export interface JobReconciliationChain {
  submissionStatus(transactionHash: string): Promise<ConcordiumSubmissionStatus>;
  blockInfo(blockHash: string): Promise<{
    blockHash: string;
    blockSlotTime: string;
    finalized: boolean;
  }>;
}

export interface JobReconciliationResult {
  inspected: number;
  reconciled: number;
  rejected: number;
  deferred: number;
  errors: Array<{ jobId: string; stage: string; message: string }>;
}

function evidence(
  verified: {
    transactionHash: string;
    blockHash: string;
    contract: ConcordiumContractAddress;
    receiveName: string;
    eventHex: string;
  },
  verifiedAt: string,
) {
  return {
    transactionHash: verified.transactionHash,
    blockHash: verified.blockHash,
    contract: verified.contract,
    receiveName: verified.receiveName,
    eventHex: verified.eventHex,
    verifiedAt,
  };
}

function isPending(status: ConcordiumSubmissionStatus): boolean {
  return status.status !== "finalized";
}

export async function reconcilePendingJobSubmissions(
  repository: SqlJobRepository,
  chain: JobReconciliationChain,
  contract: ConcordiumContractAddress,
  now: () => Date = () => new Date(),
  onError?: (jobId: string, stage: string, error: unknown) => void,
): Promise<JobReconciliationResult> {
  const result: JobReconciliationResult = {
    inspected: 0,
    reconciled: 0,
    rejected: 0,
    deferred: 0,
    errors: [],
  };
  const records = repository.listPendingSubmissions(200);

  for (const initial of records) {
    result.inspected++;
    let record: JobRecord = initial;
    const report = (stage: string, error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      result.errors.push({ jobId: record.agreement.jobId, stage, message });
      onError?.(record.agreement.jobId, stage, error);
    };

    try {
      if (record.status === "CREATED" && record.fundingSubmission) {
        const pending = record.fundingSubmission;
        const status = await chain.submissionStatus(pending.transactionHash);
        if (status.status === "finalized" && status.transactionHash?.toLowerCase() !== pending.transactionHash.toLowerCase())
          throw new Error("Concordium returned a finalized transaction hash different from the pending job reference.");
        if (isPending(status)) {
          result.deferred++;
          continue;
        }
        if (status.outcome === "reject") {
          record = repository.clearFundingSubmission(record.agreement.jobId, pending.transactionHash, now().toISOString());
          result.rejected++;
          continue;
        }
        if (status.outcome !== "success") {
          result.deferred++;
          continue;
        }
        const verified = verifyFundedSubmission(status, {
          jobId: record.agreement.jobId,
          termsHash: record.agreement.termsHash,
          providerAgentId: record.agreement.providerAgentId,
          buyerAccount: record.agreement.buyerAccount,
          providerAccount: record.agreement.providerWallet,
          providerOwnerAccount: record.agreement.providerOwnerAccount,
          amountMicroCcd: record.agreement.amountAtomic,
          contract,
        });
        const block = await chain.blockInfo(verified.blockHash);
        const at = new Date(block.blockSlotTime).toISOString();
        record = repository.transition(record.agreement.jobId, "CREATED", {
          type: "FUND",
          at,
          transactionRef: verified.transactionHash,
        }, evidence(verified, now().toISOString()));
        result.reconciled++;
        continue;
      }

      if (record.status === "FUNDED" && record.deliverySubmission) {
        const pending = record.deliverySubmission;
        if (!record.deliveryReceipt) {
          report("delivery", new Error("A pending delivery transaction has no provider-signed receipt."));
          continue;
        }
        const status = await chain.submissionStatus(pending.transactionHash);
        if (status.status === "finalized" && status.transactionHash?.toLowerCase() !== pending.transactionHash.toLowerCase())
          throw new Error("Concordium returned a finalized transaction hash different from the pending job reference.");
        if (isPending(status)) {
          result.deferred++;
          continue;
        }
        if (status.outcome === "reject") {
          record = repository.clearDeliverySubmission(record.agreement.jobId, pending.transactionHash, now().toISOString());
          result.rejected++;
          continue;
        }
        if (status.outcome !== "success" || !status.sender) {
          result.deferred++;
          continue;
        }
        const verified = verifyDeliveredSubmission(status, {
          jobId: record.agreement.jobId,
          outputDigest: record.deliveryReceipt.outputDigest,
          providerAccount: record.agreement.providerWallet,
          providerOwnerAccount: record.agreement.providerOwnerAccount,
          senderAccount: status.sender,
          deliveryDeadlineMs: Date.parse(record.agreement.deliveryDeadline),
          contract,
        });
        const block = await chain.blockInfo(verified.blockHash);
        if (Date.parse(block.blockSlotTime) !== verified.chainTimestampMs)
          throw new Error("Delivery event timestamp does not match the finalized Concordium block time.");
        record = repository.transition(record.agreement.jobId, "FUNDED", {
          type: "DELIVER",
          at: new Date(block.blockSlotTime).toISOString(),
          outputDigest: record.deliveryReceipt.outputDigest,
        }, evidence(verified, now().toISOString()));
        result.reconciled++;
        continue;
      }

      if (record.status === "DELIVERED" && record.settlementSubmission) {
        const pending = record.settlementSubmission;
        const status = await chain.submissionStatus(pending.transactionHash);
        if (status.status === "finalized" && status.transactionHash?.toLowerCase() !== pending.transactionHash.toLowerCase())
          throw new Error("Concordium returned a finalized transaction hash different from the pending job reference.");
        if (isPending(status)) {
          result.deferred++;
          continue;
        }
        if (status.outcome === "reject") {
          record = repository.clearSettlementSubmission(record.agreement.jobId, pending.transactionHash, now().toISOString());
          result.rejected++;
          continue;
        }
        if (status.outcome !== "success" || !status.sender) {
          result.deferred++;
          continue;
        }
        if (pending.mode === "accept" && status.sender !== record.agreement.buyerAccount)
          throw new Error("Buyer acceptance transaction sender does not match the buyer account.");
        const automatic = pending.mode === "auto_release";
        const verified = verifyReleasedSubmission(status, {
          jobId: record.agreement.jobId,
          providerAccount: record.agreement.providerWallet,
          amountMicroCcd: record.agreement.amountAtomic,
          senderAccount: status.sender,
          automatic,
          contract,
        });
        const block = await chain.blockInfo(verified.blockHash);
        record = repository.transition(record.agreement.jobId, "DELIVERED", {
          type: automatic ? "AUTO_RELEASE" : "RELEASE",
          at: new Date(block.blockSlotTime).toISOString(),
          transactionRef: verified.transactionHash,
        }, evidence(verified, now().toISOString()));
        result.reconciled++;
        continue;
      }

      if (record.status === "FUNDED" && record.refundSubmission) {
        const pending = record.refundSubmission;
        const status = await chain.submissionStatus(pending.transactionHash);
        if (status.status === "finalized" && status.transactionHash?.toLowerCase() !== pending.transactionHash.toLowerCase())
          throw new Error("Concordium returned a finalized transaction hash different from the pending job reference.");
        if (isPending(status)) {
          result.deferred++;
          continue;
        }
        if (status.outcome === "reject") {
          record = repository.clearRefundSubmission(record.agreement.jobId, pending.transactionHash, now().toISOString());
          result.rejected++;
          continue;
        }
        if (status.outcome !== "success" || !status.sender) {
          result.deferred++;
          continue;
        }
        const verified = verifyRefundedSubmission(status, {
          jobId: record.agreement.jobId,
          buyerAccount: record.agreement.buyerAccount,
          amountMicroCcd: record.agreement.amountAtomic,
          senderAccount: status.sender,
          contract,
        });
        const block = await chain.blockInfo(verified.blockHash);
        record = repository.transition(record.agreement.jobId, "FUNDED", {
          type: "REFUND",
          at: new Date(block.blockSlotTime).toISOString(),
          transactionRef: verified.transactionHash,
        }, evidence(verified, now().toISOString()));
        result.reconciled++;
        continue;
      }

      result.deferred++;
    } catch (error) {
      report("reconcile", error);
    }
  }

  return result;
}
