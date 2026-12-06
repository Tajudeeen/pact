import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

const path = "/.well-known/agent-card.json";
const origin = process.env.PACT_SMOKE_URL ?? "https://pact-testnet.tajudeenowoeteniyan.workers.dev";
const url = new URL(path, origin);
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const expected = sha256(await readFile(new URL(`../public${path}`, import.meta.url)));
const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15_000) });
assert.equal(response.status, 200, `${url} returned HTTP ${response.status}; expected 200`);
const contentType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
assert.equal(contentType, "application/json", "Agent Card must be served as application/json");
const bytes = Buffer.from(await response.arrayBuffer());
const actual = sha256(bytes);
assert.equal(actual, expected, "Hosted Agent Card differs from the source file");
const card = JSON.parse(bytes.toString("utf8"));
assert.ok(card && typeof card === "object" && !Array.isArray(card), "Agent Card must be a JSON object");
console.log(JSON.stringify({ url: url.href, status: response.status, contentType, sha256: actual }));
