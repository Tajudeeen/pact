import { DurableObject } from "cloudflare:workers";
import { generatePrivateKey } from "viem/accounts";
import type { Hex } from "viem";
import { RecordStore } from "../server/records";
import { DurableSqlDatabase } from "./sqlite";
import { PactService } from "../server/service";
import { createApp } from "../server/app";
import { ConcordiumJobAuth } from "../server/jobs/auth";
import { ConcordiumWalletProxy } from "../server/jobs/concordium-chain";
import { SqlJobRepository } from "../server/jobs/repository";
import { reconcilePendingJobSubmissions } from "../server/jobs/reconciliation";
import { ConcordiumMcpAgentResolver } from "../server/access/concordium-registry-mcp";
// @ts-ignore The JS module is shared with the separately bundled Pact Access Worker.
import { fetchConcordiumAccountInfo, verifyConcordiumMessageSignature } from "./access-api";
import { DreamDex } from "../server/dreamdex";
import type { Intent } from "../src/core/types";
import assets from "./assets.generated.json";
import { MarketFeed, readQuotes } from "../server/market-feed";
import type { QuoteObservation } from "../src/core/markets";

export class PactMarketFeed extends DurableObject<Cloudflare.Env> {
  private feed: MarketFeed;
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.feed = new MarketFeed(
      () => readQuotes(() => new DreamDex(undefined, WebSocket)),
      () => Date.now(),
      ctx.storage.kv.get<QuoteObservation[]>("last-quotes") ?? [],
      (rows) => ctx.storage.kv.put("last-quotes", rows),
    );
  }
  async quotes() {
    return this.feed.read();
  }
}

const terminal = new Set(["blocked", "rejected", "closed"]);
export class PactLane extends DurableObject<Cloudflare.Env> {
  private store: RecordStore;
  private jobAuth: ConcordiumJobAuth;
  private jobRegistry: ConcordiumMcpAgentResolver;
  private jobChain: ConcordiumWalletProxy;
  private service?: PactService;
  private venue: DreamDex | null = null;
  private queue: Promise<void> = Promise.resolve();
  private rates = new Map<string, { at: number; count: number }>();
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.store = new RecordStore(
      new DurableSqlDatabase(ctx.storage.sql),
      (fn) => ctx.storage.transactionSync(fn),
    );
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
  private getService() {
    if (!this.service) {
      const enabled = this.env.PACT_TESTNET_TRADING === "true";
      if (enabled && !/^0x[0-9a-fA-F]{40}$/.test(this.env.PACT_TESTNET_OWNER))
        throw new Error(
          "Cloudflare testnet execution requires a configured owner wallet.",
        );
      if (enabled) {
        // Dedicated testnet operator, generated inside private durable storage.
        // Neither the owner key nor this key is accepted through a browser API.
        let key = this.ctx.storage.kv.get<Hex>("operator-private-key");
        if (!key) {
          key = generatePrivateKey();
          this.ctx.storage.kv.put("operator-private-key", key);
        }
        this.venue = new DreamDex(key, WebSocket);
      }
      this.service = new PactService(this.store, this.venue, enabled);
    }
    return this.service;
  }
  private hasPendingJobSubmissions() {
    if (!/^\\d+$/.test(this.env.PACT_ESCROW_CONTRACT_INDEX || "")) return false;
    return new SqlJobRepository(this.store).listPendingSubmissions(1).length > 0;
  }
  private needsAlarm() {
    return this.hasPendingJobSubmissions() || this.store
      .list<Intent>("intent")
      .some((i) =>
        i.mode === "testnet"
          ? !terminal.has(i.state) ||
            (i.state === "closed" && i.settlement?.status !== "complete")
          : ["reserved", "submitted", "unknown"].includes(i.state),
      );
  }
  private async schedule() {
    if (this.needsAlarm()) {
      const current = await this.ctx.storage.getAlarm();
      const intents = this.store.list<Intent>("intent");
      const active = intents.some((i) =>
        i.mode === "testnet"
          ? !terminal.has(i.state)
          : ["reserved", "submitted", "unknown"].includes(i.state),
      );
      const jobsPending = this.hasPendingJobSubmissions();
      const retry = intents
        .filter(
          (i) =>
            i.mode === "testnet" &&
            i.state === "closed" &&
            i.settlement?.status !== "complete",
        )
        .map((i) => i.accountingRetryAt ?? Date.now() + 1000);
      const next = active
        ? Date.now() + 1000
        : jobsPending
          ? Date.now() + 15_000
          : Math.max(Date.now() + 1000, Math.min(...retry));
      if (current === null || current > next || (!active && current < next))
        await this.ctx.storage.setAlarm(next);
    } else {
      await this.ctx.storage.deleteAlarm();
      await this.venue?.shutdown();
      this.service = undefined;
      this.venue = null;
    }
  }
  async handle(request: Request): Promise<Response> {
    return this.exclusive(async () => {
      const service = this.getService();
      const app = createApp(
        service,
        this.env.PACT_ORIGIN,
        this.venue?.key?.address ?? null,
        this.env.PACT_TESTNET_OWNER || undefined,
        this.rates,
        undefined,
        undefined,
        {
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
      );
      try {
        // Persist a wakeup before a mutation can create work. An eviction after
        // approval must not leave a reserved order without an executor alarm.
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
      const service = this.getService();
      // Arm the next wakeup before network I/O, so a crash cannot strand work.
      if (this.needsAlarm()) {
        const hasActiveIntent = this.store.list<Intent>("intent").some((i) =>
          i.mode === "testnet"
            ? !terminal.has(i.state)
            : ["reserved", "submitted", "unknown"].includes(i.state),
        );
        await this.ctx.storage.setAlarm(Date.now() + (hasActiveIntent ? 1000 : 15_000));
      }
      try {
        await service.tick();
        if (this.hasPendingJobSubmissions()) {
          const index = this.env.PACT_ESCROW_CONTRACT_INDEX;
          const subindex = this.env.PACT_ESCROW_CONTRACT_SUBINDEX || "0";
          await reconcilePendingJobSubmissions(
            new SqlJobRepository(this.store),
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
    if (path === "/api/markets") {
      const headers: Record<string, string> = {
        "Cache-Control": "no-store",
        "Access-Control-Allow-Origin": "*",
        "X-Content-Type-Options": "nosniff",
      };
      if (request.method !== "GET")
        return Response.json(
          { code: "METHOD_NOT_ALLOWED" },
          { status: 405, headers },
        );
      try {
        return Response.json(
          await env.PACT_MARKETS.getByName("tokyo-public-quotes").quotes(),
          { headers },
        );
      } catch {
        return Response.json(
          {
            code: "MARKETS_UNAVAILABLE",
            message: "Live market reads are temporarily unavailable.",
          },
          { status: 503, headers },
        );
      }
    }
    if (path.startsWith("/api/")) {
      // One coordination atom per configured owner/operator lane, including its nonce.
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
              "Pact storage or execution is temporarily unavailable. Check the existing order before retrying.",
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
