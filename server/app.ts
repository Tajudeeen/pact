import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { RecordStore } from "./records";
import type { PactAccessHttpApp } from "./access/http";
import { createJobHttpRoutes, type JobHttpDependencies } from "./jobs/http";

type AppOptions = {
  origin: string;
  rate?: Map<string, { at: number; count: number }>;
  pactAccess?: PactAccessHttpApp;
  jobs?: Omit<JobHttpDependencies, "store">;
};

export function createApp(store: RecordStore, { origin, rate = new Map(), pactAccess, jobs }: AppOptions) {
  const app = new Hono();
  app.use("/api/*", bodyLimit({
    maxSize: 32768,
    onError: (c) => c.json({ code: "BODY_TOO_LARGE", message: "Request too large." }, 413),
  }));
  app.use("/api/*", async (c, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method) && c.req.header("origin") !== origin)
      return c.json({ code: "ORIGIN_REJECTED", message: "This request must come from the Pact app." }, 403);

    c.header("Cache-Control", "no-store");
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "strict-origin-when-cross-origin");

    const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
    const key = env?.incoming?.socket?.remoteAddress ?? "anonymous";
    const now = Date.now();
    if (rate.size > 10000)
      for (const [ip, entry] of rate) if (now - entry.at > 60000) rate.delete(ip);
    const previous = rate.get(key);
    const current = previous && now - previous.at <= 60000 ? previous : { at: now, count: 0 };
    current.count++;
    rate.set(key, current);
    if (current.count > 180)
      return c.json({ code: "RATE_LIMIT", message: "Too many requests. Wait a minute." }, 429);
    await next();
  });
  app.get("/api/health", (c) =>
    c.json({ status: "ok", storage: store.db.prepare("SELECT 1").get() ? "ready" : "error" }),
  );
  if (pactAccess) app.route("/", pactAccess);
  if (jobs) app.route("/", createJobHttpRoutes({ store, ...jobs }));
  app.get("/api/*", (c) => c.json({ code: "NOT_FOUND", message: "Pact API route not found." }, 404));
  return app;
}
