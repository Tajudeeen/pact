export interface FinalizedCcdTransfer {
  txHash: string;
  status: "finalized" | "failed";
  sender: string;
  recipient?: string;
  amount?: string;
  asset: "CCD";
}

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as UnknownRecord
    : null;
}

function addressString(value: unknown): string | undefined {
  if (typeof value === "string" && value.length > 0) return value;

  const record = asRecord(value);
  if (!record) return undefined;

  if (typeof record.address === "string" && record.address.length > 0) {
    return record.address;
  }

  const toString = record.toString;
  if (typeof toString === "function") {
    const rendered = toString.call(value);
    if (typeof rendered === "string" && rendered.length > 0 && rendered !== "[object Object]") {
      return rendered;
    }
  }

  return undefined;
}

/**
 * Converts a Concordium finalized block-item summary into the narrow native
 * CCD transfer shape Pact is willing to accept. Unknown transaction types,
 * non-account transactions, and malformed transfers fail closed.
 */
export function readFinalizedCcdTransfer(
  txHash: string,
  summaryValue: unknown,
  toMicroCcd: (amount: unknown) => string,
): FinalizedCcdTransfer {
  const summary = asRecord(summaryValue);
  if (!summary || summary.type !== "accountTransaction") {
    return { txHash, status: "failed", sender: "", asset: "CCD" };
  }

  const sender = addressString(summary.sender) ?? "";
  if (summary.transactionType === "failed") {
    return { txHash, status: "failed", sender, asset: "CCD" };
  }

  if (summary.transactionType !== "transfer") {
    return { txHash, status: "failed", sender, asset: "CCD" };
  }

  const transfer = asRecord(summary.transfer);
  const recipient = addressString(transfer?.to);
  if (!transfer || !recipient) {
    return { txHash, status: "failed", sender, asset: "CCD" };
  }

  try {
    const amount = toMicroCcd(transfer.amount);
    if (!/^\\d+$/.test(amount) || !sender) {
      return { txHash, status: "failed", sender, asset: "CCD" };
    }

    return {
      txHash,
      status: "finalized",
      sender,
      recipient,
      amount,
      asset: "CCD",
    };
  } catch {
    return { txHash, status: "failed", sender, asset: "CCD" };
  }
}
