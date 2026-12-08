import { createHash, randomBytes } from "node:crypto";
import { decodeAccountAddress } from "../../cloudflare/access-api.js";
import type { RecordStore } from "../records";
import type { ConcordiumAccountInfoReader, ConcordiumMessageSignatureChecker } from "../access/account-signature-verifier";
import type { JobPrincipal, JobPrincipalResolver } from "./http";

const TESTNET = "ccd:4221332d34e1694168c2a0c0b3fd0f27" as const;
const COOKIE = "pact_ccd_session";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const validAccount = (value: string) => /^[1-9A-HJ-NP-Za-km-z]{45,55}$/.test(value);

export interface ConcordiumAccountInfoSnapshot {
  accountAddress: string;
  accountThreshold: number;
  credentials: Array<{
    index: number;
    threshold: number;
    keys: Array<{ index: number; publicKey: string }>;
  }>;
}

export class ConcordiumJobAuth<AccountInfo = unknown> implements JobPrincipalResolver {
  constructor(
    private readonly store: RecordStore,
    private readonly accounts: ConcordiumAccountInfoReader<AccountInfo>,
    private readonly signatures: ConcordiumMessageSignatureChecker<AccountInfo>,
    private readonly now: () => number = () => Date.now(),
    private readonly challengeTtlMs = 5 * 60_000,
    private readonly sessionTtlMs = 24 * 60 * 60_000,
  ) {
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS challenges (
        id TEXT PRIMARY KEY,
        address TEXT NOT NULL,
        message TEXT NOT NULL,
        expires INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        owner TEXT NOT NULL,
        mode TEXT NOT NULL,
        expires INTEGER NOT NULL
      );
    `);
  }

  issueChallenge(account: string) {
    if (!validAccount(account)) throw new JobAuthError("INVALID_ACCOUNT", "Enter a valid Concordium account address.");
    const id = randomBytes(16).toString("hex");
    const nonce = randomBytes(32).toString("hex");
    const expires = this.now() + this.challengeTtlMs;
    const message = JSON.stringify({
      domain: "pact-trustbond-login",
      version: 1,
      network: TESTNET,
      account,
      challengeId: id,
      nonce,
      issuedAt: new Date(this.now()).toISOString(),
      expiresAt: new Date(expires).toISOString(),
      statement: "Sign in to Pact TrustBond. This signature does not authorize payments or withdrawals.",
    });
    this.store.db.prepare("INSERT INTO challenges VALUES(?,?,?,?)")
      .run(id, account, message, expires);
    return { challengeId: id, message, expiresAt: new Date(expires).toISOString() };
  }

  async verifyChallenge(challengeId: string, signature: unknown) {
    if (!/^[a-f0-9]{32}$/.test(challengeId))
      throw new JobAuthError("INVALID_CHALLENGE", "The signing request is invalid.");
    const row = this.store.db.prepare(
      "SELECT address, message, expires FROM challenges WHERE id=?",
    ).get(challengeId) as { address: string; message: string; expires: number } | undefined;
    if (!row || row.expires <= this.now())
      throw new JobAuthError("CHALLENGE_EXPIRED", "The signing request expired. Start again.");
    let accountInfo: AccountInfo;
    try {
      accountInfo = await this.accounts.getAccountInfo(row.address, TESTNET);
    } catch {
      throw new JobAuthError("CONCORDIUM_UNAVAILABLE", "Concordium account verification is temporarily unavailable.");
    }
    let valid = false;
    try {
      valid = await this.signatures.verifyMessageSignature(row.message, signature, accountInfo);
    } catch {
      valid = false;
    }
    if (!valid) throw new JobAuthError("BAD_SIGNATURE", "The Concordium signature could not be verified.");

    const token = randomBytes(32).toString("hex");
    const expires = this.now() + this.sessionTtlMs;
    this.store.atomic(() => {
      const consumed = this.store.db.prepare(
        "DELETE FROM challenges WHERE id=? AND expires>?",
      ).run(challengeId, this.now());
      if (Number(consumed.changes) !== 1)
        throw new JobAuthError("CHALLENGE_USED", "This signing request has already been used.");
      this.store.db.prepare("INSERT INTO sessions VALUES(?,?,?,?)")
        .run(hash(token), row.address, "concordium", expires);
    });
    return { account: row.address, token, expiresAt: new Date(expires).toISOString() };
  }

  async verifyAccountMessage(account: string, message: string, signature: unknown): Promise<boolean> {
    if (!validAccount(account) || message.length < 1 || message.length > 8000) return false;
    let accountInfo: AccountInfo;
    try {
      accountInfo = await this.accounts.getAccountInfo(account, TESTNET);
    } catch {
      throw new JobAuthError("CONCORDIUM_UNAVAILABLE", "Concordium account verification is temporarily unavailable.");
    }
    try {
      return await this.signatures.verifyMessageSignature(message, signature, accountInfo);
    } catch {
      return false;
    }
  }

  async verifyAccountMessageWithSnapshot(
    account: string,
    message: string,
    signature: unknown,
  ): Promise<{ valid: boolean; snapshot?: ConcordiumAccountInfoSnapshot }> {
    if (!validAccount(account) || message.length < 1 || message.length > 8000)
      return { valid: false };
    let accountInfo: AccountInfo;
    try {
      accountInfo = await this.accounts.getAccountInfo(account, TESTNET);
    } catch {
      throw new JobAuthError("CONCORDIUM_UNAVAILABLE", "Concordium account verification is temporarily unavailable.");
    }
    let valid = false;
    try {
      valid = await this.signatures.verifyMessageSignature(message, signature, accountInfo);
    } catch {
      valid = false;
    }
    if (!valid) return { valid: false };
    const info = accountInfo as {
      accountAddress?: Uint8Array;
      accountThreshold?: number;
      credentials?: Map<number, { threshold: number; keys: Map<number, Uint8Array> }>;
    };
    if (
      !(info.accountAddress instanceof Uint8Array) ||
      info.accountAddress.length !== 32 ||
      !Number.isInteger(info.accountThreshold) ||
      !info.credentials ||
      typeof info.credentials.entries !== "function"
    ) throw new JobAuthError("INVALID_ACCOUNT_INFO", "Concordium returned an unsupported account credential snapshot.");
    const expectedAddress = await decodeAccountAddress(account);
    if (Buffer.from(info.accountAddress).compare(Buffer.from(expectedAddress)) !== 0)
      throw new JobAuthError("INVALID_ACCOUNT_INFO", "Concordium returned credentials for a different account.");
    const snapshot: ConcordiumAccountInfoSnapshot = {
      accountAddress: Buffer.from(info.accountAddress).toString("hex"),
      accountThreshold: info.accountThreshold!,
      credentials: Array.from(info.credentials.entries()).map(([index, credential]) => ({
        index,
        threshold: credential.threshold,
        keys: Array.from(credential.keys.entries()).map(([keyIndex, publicKey]) => ({
          index: keyIndex,
          publicKey: Buffer.from(publicKey).toString("hex"),
        })),
      })),
    };
    return { valid: true, snapshot };
  }

  async resolve(request: Request): Promise<JobPrincipal | null> {
    const token = this.readCookie(request.headers.get("cookie") ?? "");
    if (!token) return null;
    const row = this.store.db.prepare(
      "SELECT owner FROM sessions WHERE token=? AND mode='concordium' AND expires>?",
    ).get(hash(token), this.now()) as { owner: string } | undefined;
    return row && validAccount(row.owner) ? { account: row.owner } : null;
  }

  revoke(token: string) {
    this.store.db.prepare("DELETE FROM sessions WHERE token=? AND mode='concordium'")
      .run(hash(token));
  }

  cookieName() {
    return COOKIE;
  }

  private readCookie(header: string): string | null {
    for (const part of header.split(";")) {
      const [name, ...value] = part.trim().split("=");
      if (name === COOKIE) return value.join("=") || null;
    }
    return null;
  }
}

export class JobAuthError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "JobAuthError";
  }
}
