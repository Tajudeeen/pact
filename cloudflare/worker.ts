import { DurableObject } from "cloudflare:workers";
import { RecordStore } from "../server/records";
import { DurableSqlDatabase } from "./sqlite";
import { createApp } from "../server/app";
import { ConcordiumJobAuth } from "../server/jobs/auth";
import { ConcordiumWalletProxy } from "../server/jobs/concordium-chain";
import { SqlJobRepository } from "../server/jobs/repository";
import { reconcilePendingJobSubmissions } from "../server/jobs/reconciliation";
import { ConcordiumMcpAgentResolver } from "../server/access/concordium-registry-mcp";
import { fetchConcordiumAccountInfo, verifyConcordiumMessageSignature, type ConcordiumAccountInfo } from "./access-api";
import assets from "./assets.generated.json";

// Historical migration class. Keep the export so deployed namespaces are preserved.
export class PactMarketFeed extends DurableObject<Cloudflare.Env> {}

export class PactLane extends DurableObject<Cloudflare.Env> {
  private store: RecordStore;
  private jobAuth: ConcordiumJobAuth<ConcordiumAccountInfo>;
  private jobRegistry: ConcordiumMcpAgentResolver;
  private jobChain: ConcordiumWalletProxy;
  private jobs: SqlJobRepository;
  private queue: Promise<void> = Promise.resolve();
  private rates = new Map<string, { at: number; count: number }>();
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.store = new RecordStore(
      new DurableSqlDatabase(ctx.storage.sql),
      (fn) => ctx.storage.transactionSync(fn),
    );
    this.jobs = new SqlJobRepository(this.store);
    const registryIndex = env.CONCORDIUM_AGENT_REGISTRY_INDEX || "12802";
    const registrySubindex = env.CONCORDIUM_AGENT_REGISTRY_SUBINDEX || "0";
    this.jobRegistry = new ConcordiumMcpAgentResolver({
      registryId: `contract:${registryIndex}/${registrySubindex}`,
    });
    this.jobChain = new ConcordiumWalletProxy(
      env.PACT_CONCORDIUM_WALLET_PROXY_URL || "https://wallet-proxy.testnet.concordium.com",
    );
    this.jobAuth = new ConcordiumJobAuth(
      this.store,
      {
        getAccountInfo: async (accountAddress, network) => {
          if (network !== "ccd:4221332d34e1694168c2a0c0b3fd0f27")
            throw new Error("TrustBond job login is currently testnet-only.");
          return fetchConcordiumAccountInfo(accountAddress);
        },
      },
      {
        verifyMessageSignature: async (message, signature, accountInfo) =>
          verifyConcordiumMessageSignature(message, "", signature, accountInfo),
      },
    );
  }
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  private hasPendingJobSubmissions() {
    return /^\d+$/.test(this.env.PACT_ESCROW_CONTRACT_INDEX || "") &&
      this.jobs.listPendingSubmissions(1).length > 0;
  }
  private async schedule() {
    if (!this.hasPendingJobSubmissions()) {
      await this.ctx.storage.deleteAlarm();
      return;
    }
    const next = Date.now() + 15_000;
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > next) await this.ctx.storage.setAlarm(next);
  }
  async handle(request: Request): Promise<Response> {
    return this.exclusive(async () => {
      const app = createApp(this.store, {
        origin: this.env.PACT_ORIGIN,
        rate: this.rates,
        jobs: {
          auth: this.jobAuth,
          registry: this.jobRegistry,
          origin: this.env.PACT_ORIGIN,
          chain: this.jobChain,
          escrow: {
            contract: {
              index: this.env.PACT_ESCROW_CONTRACT_INDEX,
              subindex: this.env.PACT_ESCROW_CONTRACT_SUBINDEX || "0",
            },
            schemaBase64: this.env.PACT_ESCROW_SCHEMA_BASE64,
          },
        },
      });
      try {
        // Persist a wakeup before a mutation can create work. An eviction after
        // submission must not leave a pending job without a reconciliation alarm.
        if (!["GET", "HEAD", "OPTIONS"].includes(request.method))
          await this.ctx.storage.setAlarm(Date.now() + 1000);
        const response = await app.fetch(request, {
          incoming: {
            socket: {
              remoteAddress:
                request.headers.get("cf-connecting-ip") ?? "anonymous",
            },
          },
        });
        return response;
      } finally {
        await this.schedule();
      }
    });
  }
  async alarm(): Promise<void> {
    return this.exclusive(async () => {
      try {
        if (this.hasPendingJobSubmissions()) {
          await this.ctx.storage.setAlarm(Date.now() + 15_000);
          const index = this.env.PACT_ESCROW_CONTRACT_INDEX;
          const subindex = this.env.PACT_ESCROW_CONTRACT_SUBINDEX || "0";
          await reconcilePendingJobSubmissions(
            this.jobs,
            this.jobChain,
            { index, subindex },
            () => new Date(),
            (jobId, stage, error) => console.error("Pact job reconciliation failed", { jobId, stage, error }),
          );
        }
      } finally {
        await this.schedule();
      }
    });
  }
}

const csp =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' https: wss:; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
export default {
  async fetch(request, env): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/")) {
      // Keep the deployed lane key so existing jobs and sessions stay reachable.
      const lane = env.PACT_LANE.getByName(
        "operator:" + (env.PACT_TESTNET_OWNER || "practice"),
      );
      let response: Response;
      try {
        response = await lane.handle(request);
      } catch {
        return Response.json(
          {
            code: "LANE_UNAVAILABLE",
            message:
              "Pact storage is temporarily unavailable. Reload the existing job before retrying.",
          },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
      response.headers.set("Content-Security-Policy", csp);
      return response;
    }
    if (!["GET", "HEAD"].includes(request.method))
      return new Response("Method not allowed", { status: 405 });
    const rows: Record<string, { content: string; type: string }> = assets;
    const asset =
      rows[path] ??
      (!path.split("/").at(-1)?.includes(".")
        ? rows["/index.html"]
        : undefined);
    if (!asset) return new Response("Not found", { status: 404 });
    return new Response(request.method === "HEAD" ? null : asset.content, {
      headers: {
        "Content-Type": asset.type,
        "Content-Security-Policy": csp,
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Cache-Control": path.startsWith("/assets/")
          ? "public, max-age=31536000, immutable"
          : "no-cache",
      },
    });
  },
} satisfies ExportedHandler<Cloudflare.Env>;
