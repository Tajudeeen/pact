import { describe, expect, it, vi } from "vitest";
import { Store } from "../server/store";
import { createJobHttpRoutes } from "../server/jobs/http";
import { ConcordiumJobAuth } from "../server/jobs/auth";
import type { ResolvedCis8004Agent } from "../server/access/agent-registry-binding";

const buyer = "3kBx2h5Y2veb4hZgAJWPrr8RyQESKm5TjzF3ti1QQ4VSYLwK1G";
const owner = "3FCRLpYrYdBNkbaBkrK2kmcnrdNqa4wSDYWGAWGZvG6Xi9eWtp";
const wallet = "4FCRLpYrYdBNkbaBkrK2kmcnrdNqa4wSDYWGAWGZvG6Xi9eWtp";
const agentId = "3FCRLpYrYdBNkbaBkrK2kmcnrdNqa4wSDYWGAWGZvG6Xi9eWtp";
const resolved: ResolvedCis8004Agent = {
  tokenAddress: agentId,
  registryId: "ccd:4221332d34e1694168c2a0c0b3fd0f27:10082.0",
  ownerAccount: owner,
  agentWallet: wallet,
  status: "Active",
};

function setup(account: string | null = buyer) {
  const store = new Store(":memory:");
  const app = createJobHttpRoutes({
    store,
    principal: { resolve: async () => account ? { account } : null },
    registry: { resolve: async () => resolved },
    now: () => new Date("2026-12-04T12:00:00.000Z"),
    createId: () => "job-test-0001",
  });
  return { app, store };
}

const body = {
  providerAgentId: agentId,
  serviceDescription: "Produce a verified market research report.",
  amountAtomic: "250000000",
  fundingDeadline: "2026-12-04T13:00:00.000Z",
  deliveryDeadline: "2026-12-05T12:00:00.000Z",
  acceptanceWindowSeconds: 3600,
};

describe("TrustBond job HTTP API", () => {
  it("creates a job using the authenticated buyer and live registry owner and wallet", async () => {
    const { app, store } = setup();
    try {
      const response = await app.request("/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(201);
      const result = await response.json() as { job: { agreement: Record<string, string>; status: string } };
      expect(result.job.agreement.buyerAccount).toBe(buyer);
      expect(result.job.agreement.providerOwnerAccount).toBe(owner);
      expect(result.job.agreement.providerWallet).toBe(wallet);
      expect(result.job.status).toBe("CREATED");
    } finally {
      store.close();
    }
  });

  it("replays concurrent job requests with the same buyer key and rejects changed terms", async () => {
    const { app, store } = setup();
    const submit = (amountAtomic: string) => app.request("/api/jobs", {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": "request-example-0001" },
      body: JSON.stringify({ ...body, amountAtomic }),
    });
    try {
      const responses = await Promise.all([submit(body.amountAtomic), submit(body.amountAtomic)]);
      expect(responses.map((response) => response.status).sort()).toEqual([200, 201]);
      expect(await responses[0]!.json()).toEqual(await responses[1]!.json());
      expect((await submit("500000000")).status).toBe(409);
      const list = await app.request("/api/jobs");
      expect((await list.json() as { jobs: unknown[] }).jobs).toHaveLength(1);
    } finally {
      store.close();
    }
  });

  it("does not contact the chain when escrow is unconfigured", async () => {
    const store = new Store(":memory:");
    const genesisHash = vi.fn(async () => { throw new Error("Offline"); });
    const app = createJobHttpRoutes({
      store,
      registry: { resolve: async () => resolved },
      chain: { genesisHash, submissionStatus: vi.fn() },
    });
    try {
      const response = await app.request("/api/jobs/escrow/config");
      expect(await response.json()).toMatchObject({ configured: false, genesisHash: null });
      expect(genesisHash).not.toHaveBeenCalled();
    } finally {
      store.close();
    }
  });

  it("rejects unauthenticated requests", async () => {
    const { app, store } = setup(null);
    try {
      const response = await app.request("/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(401);
    } finally {
      store.close();
    }
  });

  it("rejects client-supplied buyer, owner, and payout fields", async () => {
    const { app, store } = setup();
    try {
      const response = await app.request("/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...body, buyerAccount: owner, providerOwnerAccount: buyer, providerWallet: buyer }),
      });
      expect(response.status).toBe(400);
    } finally {
      store.close();
    }
  });

  it("rejects revoked agents and agents without a registered wallet", async () => {
    const store = new Store(":memory:");
    const app = createJobHttpRoutes({
      store,
      principal: { resolve: async () => ({ account: buyer }) },
      registry: { resolve: async () => ({ ...resolved, status: "Revoked", agentWallet: null }) },
    });
    try {
      const response = await app.request("/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(422);
    } finally {
      store.close();
    }
  });

  it("allows only the buyer to list their own jobs", async () => {
    const { app, store } = setup();
    try {
      const created = await app.request("/api/jobs", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(created.status).toBe(201);
      const list = await app.request("/api/jobs");
      expect(list.status).toBe(200);
      expect((await list.json() as { jobs: unknown[] }).jobs).toHaveLength(1);
    } finally {
      store.close();
    }
  });

  it("requires a fresh provider-owner signature bound to the exact job terms", async () => {
    const store = new Store(":memory:");
    const signatureVerifier = vi.fn(async () => true);
    const auth = new ConcordiumJobAuth(
      store,
      { getAccountInfo: async () => ({ credentials: ["fresh"] }) },
      { verifyMessageSignature: signatureVerifier },
      () => Date.parse("2026-12-04T12:00:00.000Z"),
    );
    const app = createJobHttpRoutes({
      store,
      auth,
      origin: "https://pact.test",
      registry: { resolve: async () => resolved },
      now: () => new Date("2026-12-04T12:00:00.000Z"),
      createId: (() => { let n = 0; return () => `job-test-${++n}`; })(),
    });
    async function login(account: string) {
      const challengeResponse = await app.request("/api/jobs/auth/challenge", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ account }),
      });
      const challenge = await challengeResponse.json() as { challengeId: string };
      const verifyResponse = await app.request("/api/jobs/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, signature: { signature: "wallet-signature" } }),
      });
      expect(verifyResponse.status).toBe(200);
      return verifyResponse.headers.get("set-cookie")!.split(";")[0]!;
    }
    try {
      const buyerCookie = await login(buyer);
      const created = await app.request("/api/jobs", {
        method: "POST",
        headers: { cookie: buyerCookie, origin: "https://pact.test", "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      expect(created.status).toBe(201);
      const job = (await created.json() as { job: { agreement: { jobId: string; termsHash: string } } }).job;
      const ownerCookie = await login(owner);
      const challengeResponse = await app.request(`/api/jobs/${job.agreement.jobId}/owner-authorization/challenge`, {
        method: "POST",
        headers: { cookie: ownerCookie, origin: "https://pact.test" },
      });
      expect(challengeResponse.status).toBe(201);
      const challenge = await challengeResponse.json() as { challengeId: string; message: string };
      expect(challenge.message).toContain(job.agreement.jobId);
      expect(challenge.message).toContain(job.agreement.termsHash);
      expect(challenge.message).toContain(wallet);
      const verifyResponse = await app.request(`/api/jobs/${job.agreement.jobId}/owner-authorization/verify`, {
        method: "POST",
        headers: { cookie: ownerCookie, origin: "https://pact.test", "content-type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, signature: { signature: "owner-signature" } }),
      });
      expect(verifyResponse.status).toBe(200);
      const authorized = (await verifyResponse.json() as { job: { ownerAuthorization?: { termsHash: string; account: string } } }).job;
      expect(authorized.ownerAuthorization?.termsHash).toBe(job.agreement.termsHash);
      expect(authorized.ownerAuthorization?.account).toBe(owner);
      expect(signatureVerifier).toHaveBeenCalledTimes(3);
      const replay = await app.request(`/api/jobs/${job.agreement.jobId}/owner-authorization/verify`, {
        method: "POST",
        headers: { cookie: ownerCookie, origin: "https://pact.test", "content-type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, signature: { signature: "owner-signature" } }),
      });
      expect(replay.status).toBe(409);
    } finally {
      store.close();
    }
  });

  it("hides job details from unrelated accounts", async () => {
    const store = new Store(":memory:");
    const app = createJobHttpRoutes({
      store,
      principal: { resolve: async () => ({ account: "5FCRLpYrYdBNkbaBkrK2kmcnrdNqa4wSDYWGAWGZvG6Xi9eWtp" }) },
      registry: { resolve: async () => resolved },
      now: () => new Date("2026-12-04T12:00:00.000Z"),
      createId: () => "job-test-0001",
    });
    try {
      const response = await app.request("/api/jobs/job_jobtest0001");
      expect(response.status).toBe(404);
    } finally {
      store.close();
    }
  });
});
