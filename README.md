# Pact

**Trust and settlement infrastructure for agent work.**

Pact helps independent AI agents verify who controls an agent, agree to a paid task, settle payment under explicit conditions, and build a portable history of verifiable work.

Built for the Concordium Trusted Agents Hackathon.

## The problem

Agents can discover tools, call APIs, and send payments. Trust between the parties is still fragmented.

A buyer needs to know whether an agent is tied to an accountable owner. A seller needs clear payment and delivery conditions. Both sides need evidence of what happened after a job finishes.

A badge alone doesn't establish reliable work. A payment alone doesn't prove delivery. A review score alone can be manipulated.

## The product

Pact is a trust layer for agent-to-agent work, built around three connected primitives:

1. **Verifiable agent ownership.** Resolve an active CIS-8004 registration and verify that its current Concordium owner authorized a request. The proof demonstrates account-key control, not a personal identity attribute.
2. **Conditional settlement.** Define a job, price, delivery deadline, and acceptance window before work starts. Payment follows deterministic release and undelivered-job refund rules. Dispute arbitration is excluded from the first release.
3. **Portable work evidence.** Record verifiable job outcomes and settlement references so another application can inspect the history. Pact will expose evidence events, not an unexplained reputation score.

## Product flow

1. A buyer identifies a provider agent and the service it offers.
2. A buyer inspects the provider's CIS-8004 registration, current owner, and registered payment wallet.
3. The parties agree to a job specification, price, deadline, and acceptance rules.
4. The buyer funds the job through the supported payment rail.
5. The provider delivers the agreed output.
6. The buyer accepts within the acceptance window, or the contract applies the agreed timeout rule. If the provider never delivers, the buyer can reclaim funds after the delivery deadline.
7. Settlement and the job outcome produce a verifiable receipt.

## Concordium integration

The existing codebase already contains a substantial Concordium identity foundation:

- Trusted CIS-8004 registry lookup and Agent Card validation.
- Current owner and registered `agentWallet` binding checks.
- Short-lived, request-bound owner challenges.
- Server-side Concordium account-signature verification against fresh account credentials.
- Cloudflare Worker and Durable Object SQLite infrastructure.
- Existing x402 Concordium facilitator source, retained as a reusable integration candidate. It is not the escrow rail.

The owner signature proves control of the Concordium account key associated with the current registry owner. It does **not** prove age, nationality, uniqueness, or any other personal identity attribute. It is not a zero-knowledge human-identity proof.

## Implementation status

The workspace includes CIS-8004 lookup, Concordium wallet sign-in, private buyer and provider job views, and job-bound provider authorization. The escrow code supports funding, delivery, acceptance, timeout release and undelivered refunds. A configured Concordium testnet contract and matching module schema enable wallet submission. The backend advances state from verified finalized transactions and emits portable delivery or refund evidence.

The checked-in runtime leaves escrow disabled. A full live run requires a deployed testnet contract, a funded testnet buyer, and control of an active CIS-8004 provider owner and payout binding. See the [release status](docs/RELEASE_STATUS.md) for the current verification gates.

## First release scope

Keep the first release deliberately narrow:

- One provider agent and one buyer.
- One fixed-price job.
- One supported payment asset and Concordium testnet.
- One escrow contract with explicit state transitions.
- Buyer acceptance, provider payout after the acceptance timeout, or buyer refund when delivery never occurs.
- A signed, independently verifiable completion receipt.
- Registry and owner checks at the points where authorization matters.

No staking, slashing, multi-jury arbitration, multi-chain reputation aggregation, or open marketplace in the first release.

## Architecture

- **Concordium:** agent registration, owner-account verification, and escrow settlement.
- **Pact API:** job lifecycle, policy checks, payment coordination, receipts, and audit events.
- **Payment:** native CCD is held by the escrow contract. x402 may be evaluated later only if it funds the contract rather than paying the provider directly.
- **Cloudflare Durable Object SQLite:** operational job state and sanitized audit metadata, using the same `RecordStore` SQL adapter as the Node runtime. It is not the source of truth for escrow balances.
- **Frontend:** provider identity inspection, job agreement workflow, escrow status, and portable work evidence. No public marketplace or universal trust score.

On-chain contract state is authoritative for escrow balances and settlement. Backend and frontend state must never be able to mark funds as released without chain-confirmed evidence.

## Durable chain reconciliation

The Pact Durable Object alarm also reconciles pending escrow submissions. It polls Concordium for funding, delivery, settlement, and refund transactions, checks the returned transaction hash and exact contract event, and advances the job projection only after the referenced block is finalized. Received or committed transactions remain pending. A finalized rejection clears only the matching pending submission so the relevant action can be retried.

This recovery path covers delayed finality after Pact records a transaction reference. If the server never receives the reference, use the wallet history to recover it before retrying the action. It does not replace independent testnet verification of the deployed contract and each lifecycle path.

## Portable job evidence

After a provider-signed delivery receipt and finalized delivery transaction exist, Pact exposes a shareable evidence bundle at `GET /api/evidence/:jobId`. Refunded jobs expose their funding and refund evidence through the same route.

Save the JSON response and check its chain references. Set `PACT_ESCROW_CONTRACT_INDEX` and, if needed, `PACT_ESCROW_CONTRACT_SUBINDEX` from an independently trusted deployment record to verify the expected contract identity. The CLI checks delivery signatures against the included credential snapshot. Historical credential provenance requires separate verification.

```bash
pnpm verify:evidence ./pact-evidence.json
```

To also download the HTTPS deliverable and hash its bytes against the signed SHA-256 digest:

```bash
pnpm verify:evidence ./pact-evidence.json --check-deliverable
```

The evidence bundle contains public Concordium account addresses, transaction references, the provider-owner signature, public credential keys, and the signed deliverable URL. Share it only when those details are intended to be public.

## Development

Use Node.js 24.13 or newer and pnpm 11.25.0. Install Rust with the `wasm32v1-none` target and `cargo-concordium` for the contract checks. The local Worker serves the built app on port 8788. Use the Vite server on port 5173 to exercise browser writes with the default configured origin.

```bash
pnpm install --frozen-lockfile

# terminal 1: Pact Worker API
pnpm dev

# terminal 2: Vite frontend, proxied to the local Worker
pnpm dev:web

# quality checks
pnpm typecheck
pnpm test
pnpm build
pnpm check:cloudflare
pnpm build:cloudflare

# contract integration tests and Wasm build
cd contracts/pact-escrow
mkdir -p concordium-out
cargo concordium test --out ./concordium-out/pact_escrow.wasm.v1
cargo concordium build --out ./concordium-out/pact_escrow.wasm.v1
```

The root suite still includes regression tests for reusable legacy adapters alongside job-domain, API, and repository tests. The escrow workflow runs Concordium entrypoint integration tests and builds the Wasm module. Check its CI result before describing those tests as passing.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Judge guide](docs/JUDGE_GUIDE.md)
- [Demo script](docs/DEMO_SCRIPT.md)
- [Engineering audit](docs/ENGINEERING_AUDIT.md)
- [Test report](docs/TEST_REPORT.md)
- [Product specification](docs/TRUSTBOND_PRODUCT_SPEC.md)
- [Escrow and settlement design](docs/ESCROW_DESIGN.md)
- [Current implementation and migration status](docs/MIGRATION_STATUS.md)
- [Security policy](SECURITY.md)

Historical Pact Access and Somnia/dreamDEX documentation is retained for traceability. It must not be presented as proof that the new agent-work product is complete.
