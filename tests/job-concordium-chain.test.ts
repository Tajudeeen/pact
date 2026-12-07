import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ConcordiumWalletProxy,
  verifyDeliveredSubmission,
  verifyFundedSubmission,
  verifyRefundedSubmission,
  verifyReleasedSubmission,
  type ConcordiumSubmissionStatus,
  type FundedEventExpectation,
} from "../server/jobs/concordium-chain";

const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function decodeAccount(value: string): Uint8Array {
  let number = 0n;
  for (const character of value) number = number * 58n + BigInt(alphabet.indexOf(character));
  let hex = number.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const decoded = hex.match(/.{2}/g)?.map((part) => Number.parseInt(part, 16)) ?? [];
  let leading = 0;
  while (leading < value.length && value[leading] === "1") leading++;
  const bytes = new Uint8Array([...new Array(leading).fill(0), ...decoded]);
  return bytes.slice(1, 33);
}

function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function fundedEvent(input: FundedEventExpectation) {
  const jobHash = sha256(input.jobId);
  const termsHash = input.termsHash.replace(/^0x/, "");
  const buyer = Buffer.from(decodeAccount(input.buyerAccount)).toString("hex");
  const provider = Buffer.from(decodeAccount(input.providerAccount)).toString("hex");
  const owner = Buffer.from(decodeAccount(input.providerOwnerAccount)).toString("hex");
  const amountBigEndian = BigInt(input.amountMicroCcd).toString(16).padStart(16, "0");
  const amount = amountBigEndian.match(/.{2}/g)!.reverse().join("");
  const agentHash = sha256(input.providerAgentId);
  return `00${jobHash}${termsHash}${agentHash}${buyer}${provider}${owner}${amount}`;
}

const expectation: FundedEventExpectation = {
  jobId: "job_test_0001",
  termsHash: `0x${"ab".repeat(32)}`,
  providerAgentId: "agent:concordium:testnet:sample",
  buyerAccount: "2xBpaHottqhwFZURMZW4uZduQvpxNDSy46iXMYs9kceNGaPpZX",
  providerAccount: "2xdTv8awN1BjgYEw8W1BVXVtiEwG2b29U8KoZQqJrDuEqddseE",
  providerOwnerAccount: "2zQ3HVh7Ef6wQTJzEG1dqNwquVNUg5Js8EkvNrhwEevjL3kQoh",
  amountMicroCcd: "250000000",
  contract: { index: "100", subindex: "0" },
};

function submission(overrides: Partial<ConcordiumSubmissionStatus> = {}): ConcordiumSubmissionStatus {
  return {
    status: "finalized",
    outcome: "success",
    transactionHash: "cd".repeat(32),
    sender: expectation.buyerAccount,
    blockHashes: ["ef".repeat(32)],
    trace: [{
      type: "updated",
      address: { index: "100", subindex: "0" },
      instigator: { type: "account", address: expectation.buyerAccount },
      amount: expectation.amountMicroCcd,
      receiveName: "pact_escrow.fund",
      events: [fundedEvent(expectation)],
    }],
    ...overrides,
  };
}

function u64le(value: string | number): string {
  return BigInt(value).toString(16).padStart(16, "0").match(/.{2}/g)!.reverse().join("");
}

const deliveryDigest = `0x${"12".repeat(32)}`;
const deliveryDeadlineMs = Date.parse("2026-12-05T12:00:00.000Z");
const deliveredAtMs = Date.parse("2026-12-04T12:30:00.000Z");

function jobEventSubmission(
  sender: string,
  receiveName: string,
  eventHex: string,
): ConcordiumSubmissionStatus {
  return {
    status: "finalized",
    outcome: "success",
    transactionHash: "34".repeat(32),
    sender,
    blockHashes: ["56".repeat(32)],
    trace: [{
      type: "updated",
      address: expectation.contract,
      instigator: { type: "account", address: sender },
      amount: "0",
      receiveName,
      events: [eventHex],
    }],
  };
}

function deliveredEvent() {
  return `01${sha256(expectation.jobId)}${deliveryDigest.slice(2)}${u64le(deliveredAtMs)}`;
}

function releasedEvent(automatic: boolean) {
  const provider = Buffer.from(decodeAccount(expectation.providerAccount)).toString("hex");
  return `02${sha256(expectation.jobId)}${provider}${u64le(expectation.amountMicroCcd)}${automatic ? "01" : "00"}`;
}

function refundedEvent() {
  const buyer = Buffer.from(decodeAccount(expectation.buyerAccount)).toString("hex");
  return `03${sha256(expectation.jobId)}${buyer}${u64le(expectation.amountMicroCcd)}`;
}

describe("Concordium escrow funding verification", () => {
  it("accepts only a finalized successful fund call with the exact agreement event", () => {
    const result = verifyFundedSubmission(submission(), expectation);
    expect(result.transactionHash).toBe("cd".repeat(32));
    expect(result.blockHash).toBe("ef".repeat(32));
    expect(result.jobIdHash).toBe(sha256(expectation.jobId));
    expect(result.amountMicroCcd).toBe(expectation.amountMicroCcd);
    expect(result.contract).toEqual(expectation.contract);
  });

  it("rejects committed transactions until they are finalized", () => {
    expect(() => verifyFundedSubmission(submission({ status: "committed" }), expectation))
      .toThrow(/not finalized/i);
  });

  it("rejects failed transactions", () => {
    expect(() => verifyFundedSubmission(submission({ outcome: "reject" }), expectation))
      .toThrow(/did not succeed/i);
  });

  it("rejects a different sender", () => {
    expect(() => verifyFundedSubmission(submission({ sender: expectation.providerOwnerAccount }), expectation))
      .toThrow(/sender does not match/i);
  });

  it("rejects a different contract, entrypoint, or attached amount", () => {
    const wrongContract = submission({
      trace: [{ ...submission().trace![0]!, address: { index: "101", subindex: "0" } }],
    });
    expect(() => verifyFundedSubmission(wrongContract, expectation)).toThrow(/matching Pact escrow/i);

    const wrongAmount = submission({
      trace: [{ ...submission().trace![0]!, amount: "250000001" }],
    });
    expect(() => verifyFundedSubmission(wrongAmount, expectation)).toThrow(/matching Pact escrow/i);

    const wrongEntrypoint = submission({
      trace: [{ ...submission().trace![0]!, receiveName: "pact_escrow.accept" }],
    });
    expect(() => verifyFundedSubmission(wrongEntrypoint, expectation)).toThrow(/matching Pact escrow/i);
  });

  it("rejects a different provider-agent commitment", () => {
    expect(() => verifyFundedSubmission(submission(), {
      ...expectation,
      providerAgentId: "agent:concordium:testnet:another-agent",
    })).toThrow(/does not match/i);
  });

  it("rejects events whose job, terms, buyer, provider, owner, or amount differs", () => {
    const altered = fundedEvent(expectation).replace(expectation.termsHash.slice(2), "cd".repeat(32));
    const wrongEvent = submission({
      trace: [{ ...submission().trace![0]!, events: [altered] }],
    });
    expect(() => verifyFundedSubmission(wrongEvent, expectation)).toThrow(/does not match/i);
  });

  it("calls platform fetch without binding it to the proxy instance", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async function (this: unknown) {
      if (this !== undefined && this !== globalThis) throw new TypeError("Illegal invocation");
      return Response.json({ genesis_block: "12".repeat(32) });
    };
    try {
      await expect(new ConcordiumWalletProxy().genesisHash()).resolves.toBe("12".repeat(32));
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("reads and validates the testnet genesis hash for wallet network matching", async () => {
    const proxy = new ConcordiumWalletProxy(
      "https://wallet-proxy.testnet.concordium.com",
      async () => new Response(JSON.stringify({ genesis_block: "12".repeat(32) }), { status: 200 }),
    );
    await expect(proxy.genesisHash()).resolves.toBe("12".repeat(32));
  });

  it("rejects malformed genesis hash responses", async () => {
    const proxy = new ConcordiumWalletProxy(
      "https://wallet-proxy.testnet.concordium.com",
      async () => new Response(JSON.stringify({ genesis_block: "wrong" }), { status: 200 }),
    );
    await expect(proxy.genesisHash()).rejects.toThrow(/invalid genesis hash/i);
  });

  it("reads finalized block slot time for contract lifecycle transitions", async () => {
    const blockHash = "34".repeat(32);
    const proxy = new ConcordiumWalletProxy(
      "https://wallet-proxy.testnet.concordium.com",
      async () => new Response(JSON.stringify({
        blockHash,
        blockSlotTime: "2026-12-04T12:30:00.000Z",
        finalized: true,
      }), { status: 200 }),
    );
    await expect(proxy.blockInfo(blockHash)).resolves.toMatchObject({
      blockHash,
      blockSlotTime: "2026-12-04T12:30:00.000Z",
      finalized: true,
    });
  });

  it("rejects a non-finalized block reference", async () => {
    const blockHash = "34".repeat(32);
    const proxy = new ConcordiumWalletProxy(
      "https://wallet-proxy.testnet.concordium.com",
      async () => new Response(JSON.stringify({
        blockHash,
        blockSlotTime: "2026-12-04T12:30:00.000Z",
        finalized: false,
      }), { status: 200 }),
    );
    await expect(proxy.blockInfo(blockHash)).rejects.toThrow(/not finalized/i);
  });

  it("rejects malformed transaction hashes before querying a proxy", async () => {
    const proxy = new ConcordiumWalletProxy("https://wallet-proxy.testnet.concordium.com", viFetch);
    await expect(proxy.submissionStatus("bad-hash")).rejects.toThrow(/valid Concordium transaction hash/i);
  });
});

describe("Concordium escrow delivery and settlement verification", () => {
  it("accepts a provider-owner delivery event bound to the signed digest and deadline", () => {
    const result = verifyDeliveredSubmission(
      jobEventSubmission(expectation.providerOwnerAccount, "pact_escrow.deliver", deliveredEvent()),
      {
        jobId: expectation.jobId,
        outputDigest: deliveryDigest,
        providerAccount: expectation.providerAccount,
        providerOwnerAccount: expectation.providerOwnerAccount,
        senderAccount: expectation.providerOwnerAccount,
        deliveryDeadlineMs,
        contract: expectation.contract,
      },
    );
    expect(result.receiveName).toBe("pact_escrow.deliver");
    expect(result.chainTimestampMs).toBe(deliveredAtMs);
  });

  it("rejects delivery from an unregistered account or after the deadline", () => {
    expect(() => verifyDeliveredSubmission(
      jobEventSubmission(expectation.buyerAccount, "pact_escrow.deliver", deliveredEvent()),
      {
        jobId: expectation.jobId,
        outputDigest: deliveryDigest,
        providerAccount: expectation.providerAccount,
        providerOwnerAccount: expectation.providerOwnerAccount,
        senderAccount: expectation.buyerAccount,
        deliveryDeadlineMs,
        contract: expectation.contract,
      },
    )).toThrow(/not the registered provider/i);

    const lateEvent = `01${sha256(expectation.jobId)}${deliveryDigest.slice(2)}${u64le(Date.parse("2026-12-06T12:00:00.000Z"))}`;
    expect(() => verifyDeliveredSubmission(
      jobEventSubmission(expectation.providerAccount, "pact_escrow.deliver", lateEvent),
      {
        jobId: expectation.jobId,
        outputDigest: deliveryDigest,
        providerAccount: expectation.providerAccount,
        providerOwnerAccount: expectation.providerOwnerAccount,
        senderAccount: expectation.providerAccount,
        deliveryDeadlineMs,
        contract: expectation.contract,
      },
    )).toThrow(/delivery deadline/i);
  });

  it("verifies buyer acceptance and acceptance-timeout release as separate contract paths", () => {
    const accepted = verifyReleasedSubmission(
      jobEventSubmission(expectation.buyerAccount, "pact_escrow.accept", releasedEvent(false)),
      {
        jobId: expectation.jobId,
        providerAccount: expectation.providerAccount,
        amountMicroCcd: expectation.amountMicroCcd,
        senderAccount: expectation.buyerAccount,
        automatic: false,
        contract: expectation.contract,
      },
    );
    expect(accepted.receiveName).toBe("pact_escrow.accept");

    const autoReleased = verifyReleasedSubmission(
      jobEventSubmission(expectation.providerOwnerAccount, "pact_escrow.auto_release", releasedEvent(true)),
      {
        jobId: expectation.jobId,
        providerAccount: expectation.providerAccount,
        amountMicroCcd: expectation.amountMicroCcd,
        senderAccount: expectation.providerOwnerAccount,
        automatic: true,
        contract: expectation.contract,
      },
    );
    expect(autoReleased.receiveName).toBe("pact_escrow.auto_release");
  });

  it("verifies an undelivered refund only to the buyer for the exact escrow amount", () => {
    const refunded = verifyRefundedSubmission(
      jobEventSubmission(expectation.buyerAccount, "pact_escrow.refund_undelivered", refundedEvent()),
      {
        jobId: expectation.jobId,
        buyerAccount: expectation.buyerAccount,
        amountMicroCcd: expectation.amountMicroCcd,
        senderAccount: expectation.buyerAccount,
        contract: expectation.contract,
      },
    );
    expect(refunded.receiveName).toBe("pact_escrow.refund_undelivered");
    expect(() => verifyRefundedSubmission(
      jobEventSubmission(expectation.providerOwnerAccount, "pact_escrow.refund_undelivered", refundedEvent()),
      {
        jobId: expectation.jobId,
        buyerAccount: expectation.buyerAccount,
        amountMicroCcd: expectation.amountMicroCcd,
        senderAccount: expectation.providerOwnerAccount,
        contract: expectation.contract,
      },
    )).toThrow(/only the buyer/i);
  });
});

const viFetch: typeof fetch = async () => new Response("{}", { status: 200 });
