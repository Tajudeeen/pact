// Read-only smoke checks for the Concordium job API and durable storage.
import { mkdirSync, writeFileSync } from "node:fs";

const origin =
  process.env.PACT_SMOKE_URL ??
  "https://pact-testnet.tajudeenowoeteniyan.workers.dev";
const tasks = [
  {
    path: "/api/health",
    valid: (body) => body?.status === "ok" && body?.storage === "ready",
    safe: (body) => ({ status: body?.status, storage: body?.storage }),
  },
  {
    path: "/api/jobs/auth/session",
    valid: (body) => body?.authenticated === false && body?.account === null,
    safe: (body) => ({ authenticated: body?.authenticated }),
  },
  {
    path: "/api/jobs",
    expectedStatus: 401,
    valid: (body) => body?.code === "SIGN_IN_REQUIRED",
    safe: (body) => ({ code: body?.code }),
  },
  {
    path: "/api/jobs/escrow/config",
    valid: (body) =>
      body?.network === "concordium-testnet" &&
      body?.asset === "CCD" &&
      typeof body?.configured === "boolean" &&
      (process.env.PACT_REQUIRE_ESCROW !== "true" || body.configured),
    safe: (body) => ({
      network: body?.network,
      asset: body?.asset,
      configured: body?.configured,
    }),
  },
];

const observed = [];
for (const task of tasks) {
  const at = Date.now();
  try {
    const response = await fetch(new URL(task.path, origin), {
      signal: AbortSignal.timeout(20000),
      headers: { accept: "application/json" },
    });
    let body;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    const valid = response.status === (task.expectedStatus ?? 200) && task.valid(body);
    observed.push({
      path: task.path,
      ok: valid,
      httpStatus: response.status,
      durationMs: Date.now() - at,
      result: body === null ? null : task.safe(body),
    });
  } catch (err) {
    observed.push({
      path: task.path,
      ok: false,
      httpStatus: null,
      durationMs: Date.now() - at,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

const report = {
  schemaVersion: 2,
  observedAt: new Date().toISOString(),
  origin,
  readOnly: true,
  checks: observed,
  passed: observed.every((item) => item.ok),
};
mkdirSync(".data/verification", { recursive: true });
const path =
  ".data/verification/live-" +
  new Date().toISOString().replaceAll(":", "-") +
  ".json";
writeFileSync(path, JSON.stringify(report, null, 2) + "\n");
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exitCode = 1;
