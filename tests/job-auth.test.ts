import { afterEach, describe, expect, it, vi } from "vitest";
import { Store } from "../server/store";
import { decodeAccountAddress } from "../cloudflare/access-api.js";
import { ConcordiumJobAuth } from "../server/jobs/auth";

const account = "3kBx2h5Y2veb4hZgAJWPrr8RyQESKm5TjzF3ti1QQ4VSYLwK1G";

describe("ConcordiumJobAuth", () => {
  let store: Store | undefined;
  afterEach(() => { store?.close(); store = undefined; });

  it("issues an expiring domain-separated challenge and creates a session after signature verification", async () => {
    store = new Store(":memory:");
    let now = 1_800_000_000_000;
    const accountInfo = { credentials: ["fresh"] };
    const verify = vi.fn(async () => true);
    const auth = new ConcordiumJobAuth(
      store,
      { getAccountInfo: async (address) => address === account ? accountInfo : null },
      { verifyMessageSignature: verify },
      () => now,
    );
    const challenge = auth.issueChallenge(account);
    expect(challenge.message).toContain('"domain":"pact-trustbond-login"');
    expect(challenge.message).toContain(account);
    const session = await auth.verifyChallenge(challenge.challengeId, { signature: "wallet-proof" });
    expect(session.account).toBe(account);
    expect(verify).toHaveBeenCalledWith(challenge.message, { signature: "wallet-proof" }, accountInfo);
    const request = new Request("https://pact.test/api/jobs", {
      headers: { cookie: `${auth.cookieName()}=${session.token}` },
    });
    await expect(auth.resolve(request)).resolves.toEqual({ account });
  });

  it("returns a portable public-key snapshot after verifying an account message", async () => {
    store = new Store(":memory:");
    const accountInfo = {
      accountAddress: await decodeAccountAddress(account),
      accountThreshold: 1,
      credentials: new Map([[0, {
        threshold: 1,
        keys: new Map([[0, new Uint8Array(32).fill(2)]]),
      }]]),
    };
    const auth = new ConcordiumJobAuth(
      store,
      { getAccountInfo: async () => accountInfo },
      { verifyMessageSignature: async () => true },
    );
    const result = await auth.verifyAccountMessageWithSnapshot(account, "portable receipt message", { signature: "signed" });
    expect(result.valid).toBe(true);
    expect(result.snapshot).toMatchObject({
      accountAddress: Buffer.from(await decodeAccountAddress(account)).toString("hex"),
      accountThreshold: 1,
      credentials: [{
        index: 0,
        threshold: 1,
        keys: [{ index: 0, publicKey: "02".repeat(32) }],
      }],
    });
  });

  it("rejects invalid signatures and leaves the challenge unconsumed", async () => {
    store = new Store(":memory:");
    const auth = new ConcordiumJobAuth(
      store,
      { getAccountInfo: async () => ({}) },
      { verifyMessageSignature: async () => false },
    );
    const challenge = auth.issueChallenge(account);
    await expect(auth.verifyChallenge(challenge.challengeId, {})).rejects.toThrow("could not be verified");
    expect(store.db.prepare("SELECT id FROM challenges WHERE id=?").get(challenge.challengeId)).toBeTruthy();
  });

  it("rejects expired and replayed challenges", async () => {
    store = new Store(":memory:");
    let now = 1_800_000_000_000;
    const auth = new ConcordiumJobAuth(
      store,
      { getAccountInfo: async () => ({}) },
      { verifyMessageSignature: async () => true },
      () => now,
    );
    const expired = auth.issueChallenge(account);
    now += 5 * 60_001;
    await expect(auth.verifyChallenge(expired.challengeId, {})).rejects.toThrow("expired");
    const fresh = auth.issueChallenge(account);
    const first = await auth.verifyChallenge(fresh.challengeId, {});
    await expect(auth.verifyChallenge(fresh.challengeId, {})).rejects.toThrow("expired");
    expect(first.account).toBe(account);
  });

  it("rejects malformed account addresses", () => {
    store = new Store(":memory:");
    const auth = new ConcordiumJobAuth(
      store,
      { getAccountInfo: async () => ({}) },
      { verifyMessageSignature: async () => true },
    );
    expect(() => auth.issueChallenge("not-an-account")).toThrow("valid Concordium");
  });
});
