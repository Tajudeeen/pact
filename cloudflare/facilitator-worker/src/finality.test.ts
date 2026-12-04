import assert from "node:assert/strict";
import test from "node:test";
import { readFinalizedCcdTransfer } from "./finality";

const sender = { toString: () => "3sender" };
const recipient = { toString: () => "3seller" };
const amountToMicroCcd = (value: unknown) => String(value);

test("accepts a finalized native CCD transfer and normalizes SDK addresses", () => {
  const result = readFinalizedCcdTransfer(
    "a".repeat(64),
    {
      type: "accountTransaction",
      transactionType: "transfer",
      sender,
      transfer: { to: recipient, amount: 1_250_000n },
    },
    amountToMicroCcd,
  );

  assert.deepEqual(result, {
    txHash: "a".repeat(64),
    status: "finalized",
    sender: "3sender",
    recipient: "3seller",
    amount: "1250000",
    asset: "CCD",
  });
});

test("rejects a failed account transaction", () => {
  const result = readFinalizedCcdTransfer(
    "b".repeat(64),
    {
      type: "accountTransaction",
      transactionType: "failed",
      sender,
      failedTransactionType: "transfer",
    },
    amountToMicroCcd,
  );

  assert.equal(result.status, "failed");
});

test("rejects non-transfer account transactions", () => {
  const result = readFinalizedCcdTransfer(
    "c".repeat(64),
    {
      type: "accountTransaction",
      transactionType: "configureBaker",
      sender,
    },
    amountToMicroCcd,
  );

  assert.equal(result.status, "failed");
  assert.equal(result.recipient, undefined);
  assert.equal(result.amount, undefined);
});

test("rejects chain updates and other non-account summaries", () => {
  const result = readFinalizedCcdTransfer(
    "d".repeat(64),
    { type: "updateTransaction", transactionType: "protocolUpdate" },
    amountToMicroCcd,
  );

  assert.equal(result.status, "failed");
});

test("rejects malformed transfers and amount conversion failures", () => {
  const missingRecipient = readFinalizedCcdTransfer(
    "e".repeat(64),
    {
      type: "accountTransaction",
      transactionType: "transfer",
      sender,
      transfer: { amount: 100n },
    },
    amountToMicroCcd,
  );
  const invalidAmount = readFinalizedCcdTransfer(
    "f".repeat(64),
    {
      type: "accountTransaction",
      transactionType: "transfer",
      sender,
      transfer: { to: recipient, amount: "not-an-amount" },
    },
    () => {
      throw new Error("invalid amount");
    },
  );

  assert.equal(missingRecipient.status, "failed");
  assert.equal(invalidAmount.status, "failed");
});
