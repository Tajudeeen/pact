import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Store } from "./store";
import { createApp } from "./app";
import { existsSync } from "node:fs";
import { createPactAccessRuntime } from "./access/runtime";
import { createPactAccessHttpRoutes } from "./access/http";
import { FileProtectedResource } from "./access/file-resource";
const port = Number(process.env.PORT ?? 8787);
const origin =
  process.env.PACT_ORIGIN ??
  (process.env.NODE_ENV === "production"
    ? `http://localhost:${port}`
    : "http://localhost:5173");

try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required when PACT_ACCESS_ENABLED=true.`);
  return value;
}

const store = new Store(process.env.PACT_DATABASE ?? ".data/pact.sqlite");

const pactAccessEnabled = process.env.PACT_ACCESS_ENABLED === "true";
const pactAccess = pactAccessEnabled
  ? await createPactAccessRuntime(store, {
      sellerId: requiredEnv("PACT_ACCESS_SELLER_ID"),
      resourceUrl: requiredEnv("PACT_ACCESS_RESOURCE_URL"),
      routePath: process.env.PACT_ACCESS_ROUTE ?? "/api/access/resource",
      network: "ccd:4221332d34e1694168c2a0c0b3fd0f27",
      registryId: requiredEnv("CONCORDIUM_AGENT_REGISTRY_ID"),
      registryMcpUrl: process.env.CONCORDIUM_AGENT_REGISTRY_MCP_URL,
      facilitatorUrl: requiredEnv("X402_FACILITATOR_URL"),
      facilitatorAuthToken: requiredEnv("X402_FACILITATOR_TOKEN"),
      payTo: requiredEnv("PACT_SELLER_PAY_TO"),
      amount: requiredEnv("PACT_ACCESS_PRICE_ATOMIC"),
      asset: process.env.PACT_ACCESS_ASSET ?? "CCD",
      description: process.env.PACT_ACCESS_DESCRIPTION ?? "Protected data resource",
      mimeType: process.env.PACT_ACCESS_MIME_TYPE ?? "application/octet-stream",
      resource: new FileProtectedResource(
        process.env.PACT_ACCESS_RESOURCE_ROOT ?? ".data/protected",
        requiredEnv("PACT_ACCESS_RESOURCE_FILE"),
      ),
    })
  : null;

const pactAccessRoutes = pactAccess
  ? createPactAccessHttpRoutes(pactAccess, {
      routePath: process.env.PACT_ACCESS_ROUTE ?? "/api/access/resource",
      mimeType: process.env.PACT_ACCESS_MIME_TYPE ?? "application/octet-stream",
    })
  : undefined;

const app = createApp(store, { origin, pactAccess: pactAccessRoutes });
app.get("*", async (c, next) => {
  c.header(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https: wss:; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  );
  await next();
});
if (existsSync("dist/index.html")) {
  app.get("*", serveStatic({ root: "./dist" }));
  app.get("*", serveStatic({ path: "./dist/index.html" }));
}
const server = serve({ fetch: app.fetch, hostname: "0.0.0.0", port }, () =>
  console.log(
    `Pact listening on ${port}. Pact Access ${pactAccessEnabled ? "enabled" : "disabled"}.`,
  ),
);

async function stop() {
  server.close();
  await pactAccess?.shutdown();
  store.close();
  process.exit(0);
}
process.on("SIGTERM", () => void stop());
process.on("SIGINT", () => void stop());
