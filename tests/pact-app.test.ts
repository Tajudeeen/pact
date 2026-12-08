import { expect, it } from "vitest";
import { createApp } from "../server/app";
import { Store } from "../server/store";

it("exposes the Concordium API behind the origin guard and retires market quotes", async () => {
  const store = new Store(":memory:");
  try {
    const origin = "https://pact.test";
    const app = createApp(store, {
      origin,
      jobs: { registry: { resolve: async () => null } },
    });

    const health = await app.request("/api/health");
    expect(await health.json()).toEqual({ status: "ok", storage: "ready" });
    expect(health.headers.get("Cache-Control")).toBe("no-store");

    const jobs = await app.request("/api/jobs");
    expect(jobs.status).toBe(401);
    expect(await jobs.json()).toMatchObject({ code: "SIGN_IN_REQUIRED" });

    const externalWrite = await app.request("/api/jobs", {
      method: "POST",
      headers: { origin: "https://other.test" },
    });
    expect(externalWrite.status).toBe(403);
    expect(await externalWrite.json()).toMatchObject({ code: "ORIGIN_REJECTED" });
    expect((await app.request("/api/markets")).status).toBe(404);
  } finally {
    store.close();
  }
});
