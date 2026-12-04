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

export class ConcordiumWalletProxy {
  constructor(
    private readonly baseUrl = "https://wallet-proxy.testnet.concordium.com",
    private readonly fetcher: typeof fetch = fetch,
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
