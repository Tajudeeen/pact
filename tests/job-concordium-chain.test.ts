import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ConcordiumWalletProxy,
  verifyFundedSubmission,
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

  it("rejects malformed transaction hashes before querying a proxy", async () => {
    const proxy = new ConcordiumWalletProxy("https://wallet-proxy.testnet.concordium.com", viFetch);
    await expect(proxy.submissionStatus("bad-hash")).rejects.toThrow(/valid Concordium transaction hash/i);
  });
});

const viFetch: typeof fetch = async () => new Response("{}", { status: 200 });
