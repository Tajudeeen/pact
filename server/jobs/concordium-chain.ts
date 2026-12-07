import { createHash } from "node:crypto";

export interface ConcordiumContractAddress {
  index: string;
  subindex: string;
}

export interface ConcordiumUpdateTrace {
  type: string;
  address?: { index: string | number; subindex: string | number };
  instigator?: { type?: string; address?: string } | string;
  amount?: string | number;
  receiveName?: string;
  events?: string[];
}

export interface ConcordiumBlockInfo {
  blockHash: string;
  blockSlotTime: string;
  finalized: boolean;
}

export interface ConcordiumSubmissionStatus {
  status: "absent" | "received" | "committed" | "finalized" | string;
  outcome?: "success" | "reject" | "ambiguous" | string;
  transactionHash?: string;
  sender?: string | null;
  blockHashes?: string[];
  trace?: ConcordiumUpdateTrace[];
  rejectReason?: unknown;
}

export interface FundedEventExpectation {
  jobId: string;
  termsHash: string;
  providerAgentId: string;
  buyerAccount: string;
  providerAccount: string;
  providerOwnerAccount: string;
  amountMicroCcd: string;
  contract: ConcordiumContractAddress;
}

export interface VerifiedFundedEvent {
  transactionHash: string;
  blockHash: string;
  contract: ConcordiumContractAddress;
  receiveName: string;
  jobIdHash: string;
  termsHash: string;
  providerAgentHash: string;
  buyerAccount: string;
  providerAccount: string;
  providerOwnerAccount: string;
  amountMicroCcd: string;
  eventHex: string;
}

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const FUND_EVENT_VARIANT = 0;
const FUND_EVENT_BYTES = 1 + 32 + 32 + 32 + 32 + 32 + 32 + 8;

function decodeBase58Account(value: string): Uint8Array {
  if (!/^[1-9A-HJ-NP-Za-km-z]{45,55}$/.test(value))
    throw new Error("Invalid Concordium account address.");
  let number = 0n;
  for (const character of value) {
    const digit = BASE58.indexOf(character);
    if (digit < 0) throw new Error("Invalid Concordium account address.");
    number = number * 58n + BigInt(digit);
  }
  let hex = number.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  const decoded = hex.match(/.{2}/g)?.map((byte) => Number.parseInt(byte, 16)) ?? [];
  let leadingZeroes = 0;
  while (leadingZeroes < value.length && value[leadingZeroes] === "1") leadingZeroes++;
  const bytes = new Uint8Array([...new Array(leadingZeroes).fill(0), ...decoded]);
  if (bytes.length !== 37 || bytes[0] !== 1)
    throw new Error("Unsupported Concordium account address encoding.");
  const payload = bytes.slice(0, -4);
  const checksum = bytes.slice(-4);
  const first = createHash("sha256").update(payload).digest();
  const expected = createHash("sha256").update(first).digest().subarray(0, 4);
  if (checksum.some((byte, index) => byte !== expected[index]))
    throw new Error("Invalid Concordium account address checksum.");
  return bytes.slice(1, 33);
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function bytesHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexBytes(value: string): Uint8Array | null {
  const normalized = value.startsWith("0x") ? value.slice(2) : value;
  if (!/^(?:[0-9a-fA-F]{2})+$/.test(normalized)) return null;
  return new Uint8Array(normalized.match(/.{2}/g)!.map((byte) => Number.parseInt(byte, 16)));
}

function readU64LittleEndian(bytes: Uint8Array, offset: number): string {
  let value = 0n;
  for (let index = 7; index >= 0; index--)
    value = (value << 8n) | BigInt(bytes[offset + index]!);
  return value.toString();
}

function decodeFundedEvent(eventHex: string) {
  const bytes = hexBytes(eventHex);
  if (!bytes || bytes.length !== FUND_EVENT_BYTES || bytes[0] !== FUND_EVENT_VARIANT)
    return null;
  let offset = 1;
  const take32 = () => {
    const value = bytes.slice(offset, offset + 32);
    offset += 32;
    return bytesHex(value);
  };
  const jobIdHash = take32();
  const termsHash = take32();
  const providerAgentHash = take32();
  const buyer = take32();
  const provider = take32();
  const providerOwner = take32();
  const amountMicroCcd = readU64LittleEndian(bytes, offset);
  return { jobIdHash, termsHash, providerAgentHash, buyer, provider, providerOwner, amountMicroCcd };
}

function instigatorAddress(value: ConcordiumUpdateTrace["instigator"]): string | undefined {
  return typeof value === "string" ? value : value?.address;
}

function atomicAmount(value: string | number | undefined): string | null {
  if (typeof value === "string" && /^\d+$/.test(value)) return value;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0)
    return String(value);
  return null;
}

function addressMatches(actual: ConcordiumUpdateTrace["address"], expected: ConcordiumContractAddress) {
  return Boolean(
    actual &&
    String(actual.index) === expected.index &&
    String(actual.subindex) === expected.subindex
  );
}

export function verifyFundedSubmission(
  submission: ConcordiumSubmissionStatus,
  expectation: FundedEventExpectation,
): VerifiedFundedEvent {
  if (submission.status !== "finalized")
    throw new Error("The funding transaction is not finalized yet.");
  if (submission.outcome !== "success")
    throw new Error("The finalized funding transaction did not succeed.");
  if (!submission.transactionHash || !/^[0-9a-f]{64}$/i.test(submission.transactionHash))
    throw new Error("Concordium did not return a valid finalized transaction hash.");
  if (!submission.sender || submission.sender !== expectation.buyerAccount)
    throw new Error("The finalized transaction sender does not match the buyer account.");

  const buyerBytes = bytesHex(decodeBase58Account(expectation.buyerAccount));
  const providerBytes = bytesHex(decodeBase58Account(expectation.providerAccount));
  const ownerBytes = bytesHex(decodeBase58Account(expectation.providerOwnerAccount));
  const termsHash = expectation.termsHash.replace(/^0x/, "").toLowerCase();
  const providerAgentHash = sha256Hex(expectation.providerAgentId);
  if (!/^[0-9a-f]{64}$/.test(termsHash))
    throw new Error("The job terms hash is invalid.");

  const matching = (submission.trace ?? []).filter((item) =>
    item.type === "updated" &&
    addressMatches(item.address, expectation.contract) &&
    instigatorAddress(item.instigator) === expectation.buyerAccount &&
    item.receiveName === "pact_escrow.fund" &&
    atomicAmount(item.amount) === expectation.amountMicroCcd
  );

  if (matching.length !== 1)
    throw new Error("The finalized transaction does not contain exactly one matching Pact escrow funding call.");

  const trace = matching[0]!;
  const expectedJobHash = sha256Hex(expectation.jobId);
  const funded = (trace.events ?? [])
    .map(decodeFundedEvent)
    .find((event) =>
      event &&
      event.jobIdHash === expectedJobHash &&
      event.termsHash === termsHash &&
      event.providerAgentHash === providerAgentHash &&
      event.buyer === buyerBytes &&
      event.provider === providerBytes &&
      event.providerOwner === ownerBytes &&
      event.amountMicroCcd === expectation.amountMicroCcd
    );

  if (!funded)
    throw new Error("The finalized contract event does not match the immutable Pact job agreement.");

  const blockHash = submission.blockHashes?.[0];
  if (
    submission.blockHashes?.length !== 1 ||
    !blockHash ||
    !/^[0-9a-f]{64}$/i.test(blockHash)
  ) throw new Error("The finalized transaction has no unique valid finalized block reference.");

  return {
    transactionHash: submission.transactionHash.toLowerCase(),
    blockHash: blockHash.toLowerCase(),
    contract: expectation.contract,
    receiveName: trace.receiveName!,
    jobIdHash: funded.jobIdHash,
    termsHash: funded.termsHash,
    providerAgentHash: funded.providerAgentHash,
    buyerAccount: expectation.buyerAccount,
    providerAccount: expectation.providerAccount,
    providerOwnerAccount: expectation.providerOwnerAccount,
    amountMicroCcd: funded.amountMicroCcd,
    eventHex: (trace.events ?? []).find((event) => {
      const decoded = decodeFundedEvent(event);
      return decoded?.jobIdHash === expectedJobHash &&
        decoded.termsHash === termsHash &&
        decoded.providerAgentHash === providerAgentHash &&
        decoded.buyer === buyerBytes &&
        decoded.provider === providerBytes &&
        decoded.providerOwner === ownerBytes &&
        decoded.amountMicroCcd === expectation.amountMicroCcd;
    })!,
  };
}

export interface VerifiedJobEvent {
  transactionHash: string;
  blockHash: string;
  contract: ConcordiumContractAddress;
  receiveName: string;
  eventHex: string;
  chainTimestampMs?: number;
}

function finalizedUpdate(
  submission: ConcordiumSubmissionStatus,
  expectation: {
    contract: ConcordiumContractAddress;
    receiveName: string;
    senderAccount: string;
  },
) {
  if (submission.status !== "finalized")
    throw new Error("The Concordium transaction is not finalized yet.");
  if (submission.outcome !== "success")
    throw new Error("The finalized Concordium transaction did not succeed.");
  if (!submission.transactionHash || !/^[0-9a-f]{64}$/i.test(submission.transactionHash))
    throw new Error("Concordium did not return a valid finalized transaction hash.");
  if (submission.sender !== expectation.senderAccount)
    throw new Error("The finalized transaction sender does not match the authenticated account.");
  const blockHash = submission.blockHashes?.[0];
  if (
    submission.blockHashes?.length !== 1 ||
    !blockHash ||
    !/^[0-9a-f]{64}$/i.test(blockHash)
  ) throw new Error("The finalized transaction has no unique valid finalized block reference.");
  const matching = (submission.trace ?? []).filter((item) =>
    item.type === "updated" &&
    addressMatches(item.address, expectation.contract) &&
    instigatorAddress(item.instigator) === expectation.senderAccount &&
    item.receiveName === expectation.receiveName &&
    atomicAmount(item.amount) === "0"
  );
  if (matching.length !== 1)
    throw new Error("The finalized transaction does not contain exactly one matching Pact escrow call.");
  return {
    trace: matching[0]!,
    transactionHash: submission.transactionHash.toLowerCase(),
    blockHash: blockHash.toLowerCase(),
  };
}

function decodeDeliveredEvent(eventHex: string) {
  const bytes = hexBytes(eventHex);
  if (!bytes || bytes.length !== 1 + 32 + 32 + 8 || bytes[0] !== 1) return null;
  const deliveredAt = BigInt(readU64LittleEndian(bytes, 65));
  if (deliveredAt > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return {
    jobIdHash: bytesHex(bytes.slice(1, 33)),
    outputDigest: bytesHex(bytes.slice(33, 65)),
    deliveredAtMs: Number(deliveredAt),
  };
}

function decodeReleasedEvent(eventHex: string) {
  const bytes = hexBytes(eventHex);
  if (!bytes || bytes.length !== 1 + 32 + 32 + 8 + 1 || bytes[0] !== 2) return null;
  const automatic = bytes[73];
  if (automatic !== 0 && automatic !== 1) return null;
  return {
    jobIdHash: bytesHex(bytes.slice(1, 33)),
    provider: bytesHex(bytes.slice(33, 65)),
    amountMicroCcd: readU64LittleEndian(bytes, 65),
    automatic: automatic === 1,
  };
}

function decodeRefundedEvent(eventHex: string) {
  const bytes = hexBytes(eventHex);
  if (!bytes || bytes.length !== 1 + 32 + 32 + 8 || bytes[0] !== 3) return null;
  return {
    jobIdHash: bytesHex(bytes.slice(1, 33)),
    buyer: bytesHex(bytes.slice(33, 65)),
    amountMicroCcd: readU64LittleEndian(bytes, 65),
  };
}

function expectedDigest(value: string): string {
  const normalized = value.replace(/^0x/, "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(normalized)) throw new Error("The delivery digest is invalid.");
  return normalized;
}

export function verifyDeliveredSubmission(
  submission: ConcordiumSubmissionStatus,
  expectation: {
    jobId: string;
    outputDigest: string;
    providerAccount: string;
    providerOwnerAccount: string;
    senderAccount: string;
    deliveryDeadlineMs: number;
    contract: ConcordiumContractAddress;
  },
): VerifiedJobEvent {
  if (![expectation.providerAccount, expectation.providerOwnerAccount].includes(expectation.senderAccount))
    throw new Error("The delivery transaction sender is not the registered provider or verified owner.");
  const { trace, transactionHash, blockHash } = finalizedUpdate(submission, {
    contract: expectation.contract,
    receiveName: "pact_escrow.deliver",
    senderAccount: expectation.senderAccount,
  });
  const jobIdHash = sha256Hex(expectation.jobId);
  const outputDigest = expectedDigest(expectation.outputDigest);
  const eventHex = (trace.events ?? []).find((event) => {
    const decoded = decodeDeliveredEvent(event);
    return decoded?.jobIdHash === jobIdHash &&
      decoded.outputDigest === outputDigest &&
      decoded.deliveredAtMs > 0 &&
      decoded.deliveredAtMs <= expectation.deliveryDeadlineMs;
  });
  const decoded = eventHex ? decodeDeliveredEvent(eventHex) : null;
  if (!eventHex || !decoded)
    throw new Error("The finalized delivery event does not match the signed receipt or delivery deadline.");
  return {
    transactionHash,
    blockHash,
    contract: expectation.contract,
    receiveName: trace.receiveName!,
    eventHex,
    chainTimestampMs: decoded.deliveredAtMs,
  };
}

export function verifyReleasedSubmission(
  submission: ConcordiumSubmissionStatus,
  expectation: {
    jobId: string;
    providerAccount: string;
    amountMicroCcd: string;
    senderAccount: string;
    automatic: boolean;
    contract: ConcordiumContractAddress;
  },
): VerifiedJobEvent {
  const receiveName = expectation.automatic ? "pact_escrow.auto_release" : "pact_escrow.accept";
  const { trace, transactionHash, blockHash } = finalizedUpdate(submission, {
    contract: expectation.contract,
    receiveName,
    senderAccount: expectation.senderAccount,
  });
  const jobIdHash = sha256Hex(expectation.jobId);
  const provider = bytesHex(decodeBase58Account(expectation.providerAccount));
  const eventHex = (trace.events ?? []).find((event) => {
    const decoded = decodeReleasedEvent(event);
    return decoded?.jobIdHash === jobIdHash &&
      decoded.provider === provider &&
      decoded.amountMicroCcd === expectation.amountMicroCcd &&
      decoded.automatic === expectation.automatic;
  });
  if (!eventHex)
    throw new Error("The finalized release event does not match the provider, amount, and release path.");
  return {
    transactionHash,
    blockHash,
    contract: expectation.contract,
    receiveName,
    eventHex,
  };
}

export function verifyRefundedSubmission(
  submission: ConcordiumSubmissionStatus,
  expectation: {
    jobId: string;
    buyerAccount: string;
    amountMicroCcd: string;
    senderAccount: string;
    contract: ConcordiumContractAddress;
  },
): VerifiedJobEvent {
  if (expectation.senderAccount !== expectation.buyerAccount)
    throw new Error("Only the buyer can submit the undelivered-job refund.");
  const { trace, transactionHash, blockHash } = finalizedUpdate(submission, {
    contract: expectation.contract,
    receiveName: "pact_escrow.refund_undelivered",
    senderAccount: expectation.senderAccount,
  });
  const jobIdHash = sha256Hex(expectation.jobId);
  const buyer = bytesHex(decodeBase58Account(expectation.buyerAccount));
  const eventHex = (trace.events ?? []).find((event) => {
    const decoded = decodeRefundedEvent(event);
    return decoded?.jobIdHash === jobIdHash &&
      decoded.buyer === buyer &&
      decoded.amountMicroCcd === expectation.amountMicroCcd;
  });
  if (!eventHex)
    throw new Error("The finalized refund event does not match the buyer and exact escrow amount.");
  return {
    transactionHash,
    blockHash,
    contract: expectation.contract,
    receiveName: trace.receiveName!,
    eventHex,
  };
}

export class ConcordiumWalletProxy {
  constructor(
    private readonly baseUrl = "https://wallet-proxy.testnet.concordium.com",
    private readonly fetcher: typeof fetch = (...args) => globalThis.fetch(...args),
  ) {
    const parsed = new URL(baseUrl);
    if (
      (parsed.protocol !== "https:" || parsed.hostname !== "wallet-proxy.testnet.concordium.com") &&
      parsed.hostname !== "localhost"
    ) throw new Error("Pact v1 must use the Concordium testnet Wallet Proxy.");
  }

  async genesisHash(): Promise<string> {
    const response = await this.fetcher(
      `${this.baseUrl.replace(/\/$/, "")}/v0/genesisHash`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) },
    );
    if (!response.ok) throw new Error(`Concordium Wallet Proxy returned ${response.status}.`);
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || typeof (payload as { genesis_block?: unknown }).genesis_block !== "string")
      throw new Error("Concordium Wallet Proxy returned a malformed genesis hash.");
    const genesisHash = (payload as { genesis_block: string }).genesis_block.toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(genesisHash))
      throw new Error("Concordium Wallet Proxy returned an invalid genesis hash.");
    return genesisHash;
  }

  async blockInfo(blockHash: string): Promise<ConcordiumBlockInfo> {
    if (!/^[0-9a-f]{64}$/i.test(blockHash))
      throw new Error("A valid Concordium block hash is required.");
    const response = await this.fetcher(
      `${this.baseUrl.replace(/\/$/, "")}/v0/blockInfo/${blockHash.toLowerCase()}`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) },
    );
    if (!response.ok) throw new Error(`Concordium Wallet Proxy returned ${response.status} for block info.`);
    const payload: unknown = await response.json();
    if (
      !payload ||
      typeof payload !== "object" ||
      typeof (payload as { blockHash?: unknown }).blockHash !== "string" ||
      typeof (payload as { blockSlotTime?: unknown }).blockSlotTime !== "string" ||
      typeof (payload as { finalized?: unknown }).finalized !== "boolean"
    ) throw new Error("Concordium Wallet Proxy returned malformed block information.");
    const block = payload as ConcordiumBlockInfo;
    if (
      block.blockHash.toLowerCase() !== blockHash.toLowerCase() ||
      !Number.isFinite(Date.parse(block.blockSlotTime)) ||
      !block.finalized
    ) throw new Error("The transaction block is not finalized or does not match its block reference.");
    return block;
  }

  async submissionStatus(transactionHash: string): Promise<ConcordiumSubmissionStatus> {
    if (!/^[0-9a-f]{64}$/i.test(transactionHash))
      throw new Error("A valid Concordium transaction hash is required.");
    const response = await this.fetcher(
      `${this.baseUrl.replace(/\/$/, "")}/v0/submissionStatus/${transactionHash.toLowerCase()}`,
      { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) },
    );
    if (!response.ok)
      throw new Error(`Concordium Wallet Proxy returned ${response.status}.`);
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      throw new Error("Concordium Wallet Proxy returned malformed transaction status.");
    return payload as ConcordiumSubmissionStatus;
  }
}
