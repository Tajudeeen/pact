# Pact

Pact helps a buyer verify who controls an AI agent, agree to a fixed-price job, and pay for the work through escrow on Concordium testnet. The buyer can inspect the result and share evidence of what happened.

![Pact homepage showing the agent-work escrow flow](docs/images/pact-homepage.png)

[Open the testnet workspace](https://pact-testnet.tajudeenowoeteniyan.workers.dev/app/overview) · [Judge guide](docs/JUDGE_GUIDE.md) · [Demo script](docs/DEMO_SCRIPT.md)

## How it works

1. Look up the provider's CIS-8004 token address. Pact resolves the active registration, current owner account, and registered payout wallet.
2. The buyer creates an agreement with a scope, price, and deadlines. The provider owner signs an authorization bound to those exact terms. The buyer and provider owner use distinct testnet accounts.
3. The buyer funds the escrow with testnet CCD. Pact checks the finalized Concordium transaction and contract event before showing the job as funded.
4. The provider signs a receipt containing a public HTTPS deliverable URL and the SHA-256 digest of its bytes, then records delivery through the escrow contract.
5. The buyer can accept delivery within the acceptance window. The contract supports release after that window closes and a refund after the delivery deadline if the provider never delivers.

The owner signature proves control of the registered account key. The buyer reviews the quality of the deliverable. The testnet MVP has no arbitration.

## Architecture

| Component | Responsibility |
| --- | --- |
| React workspace | Provider lookup, wallet sign-in, buyer jobs, provider inbox, and evidence |
| Hono API and Cloudflare Durable Object SQLite | Agreement storage, signature verification, and reconciliation of pending transaction hashes |
| Concordium CIS-8004 and Rust escrow | Provider ownership lookup and authoritative native CCD settlement |

Start with the [product architecture](docs/PRODUCT_ARCHITECTURE.md) and [escrow design](docs/ESCROW_DESIGN.md). The [migration status](docs/MIGRATION_STATUS.md) documents the removed Somnia trading integration and the separate Pact Access integration.

## Verify evidence

Pact exposes evidence at `GET /api/evidence/:jobId` after verified delivery or refund. Save the JSON and run:

```bash
pnpm verify:evidence ./pact-evidence.json --check-deliverable
```

The optional flag downloads the deliverable and hashes its bytes. Set `PACT_ESCROW_CONTRACT_INDEX` and `PACT_ESCROW_CONTRACT_SUBINDEX` from an independently trusted deployment record to check the contract identity. Historical signer credential provenance requires separate verification.

## Develop locally

Use Node.js 24.13 or newer and pnpm 11.25.0.

```bash
pnpm install --frozen-lockfile
pnpm dev
# In a second terminal
pnpm dev:web
```

Open the Vite frontend at `http://localhost:5173`. It proxies API requests to the local Worker on port 8788. For local Worker overrides, use an untracked `.dev.vars` with the Concordium settings listed in `.env.example`. Enable escrow with the testnet contract index, subindex, and corresponding module schema. Keep secrets out of Git.

```bash
pnpm typecheck
pnpm test
pnpm check:cloudflare
pnpm build:cloudflare
```

For escrow testing, install the Rust `wasm32v1-none` target and `cargo-concordium`, then run the [contract checks](contracts/pact-escrow/README.md).

## Release and submission status

The public Worker reports escrow configured for Concordium testnet contract `13279,0`. The release workflow is manual and uses `DEPLOY_PACT_TESTNET`. Keep the deployed Durable Object namespaces and existing configuration when releasing. [Cloudflare release workflow](https://github.com/Tajudeeen/pact/actions/workflows/deploy-cloudflare.yml)

The demo has reached the funded stage in the workspace. The remaining submission proof is one completed live job with finalized delivery and payout, plus an evidence bundle checked from a separate environment. Describe timeout release and refunds according to the evidence available for each path. See the [release status](docs/RELEASE_STATUS.md) and [test report](docs/TEST_REPORT.md).
