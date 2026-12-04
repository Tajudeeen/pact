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

## Honest implementation status

The public landing page and workspace now present the agent-work trust and conditional-settlement product. Pact Access and the earlier trading system remain historical code, not current user journeys.

**Existing foundation**
- Frontend and operational workspace.
- Concordium registry and owner-verification backend.
- x402 facilitator source and buyer-agent example.
- Tests and operational documentation for the previous proof-gated resource flow.

**Implemented in the current API branch**
- Authenticated Concordium login challenges with five-minute expiry, fresh account credentials, signature verification, one-time challenge consumption, and hashed session tokens.
- Job creation and private job reads backed by Durable Object SQLite through the shared `RecordStore`.
- Buyer identity is taken from the authenticated session. Provider owner and payout wallet are resolved from the trusted CIS-8004 registry, and the token address is checked against the configured registry contract tuple.
- Job API routes are mounted in the main Cloudflare Worker. Registry lookup uses Concordium's hosted Agent Registry MCP service. Account credentials and signatures reuse the existing Worker-compatible gRPC-Web verification implementation.

**Implemented in the current job workflow**
- Concordium Wallet for Web login with a short-lived challenge verified server-side against fresh account credentials.
- Buyer creates fixed-price job agreements against an active CIS-8004 provider. Buyer identity comes from the authenticated account, while provider owner and payout wallet come from the trusted registry.
- Provider owner loads their agent's inbox and signs a one-time message bound to the exact job ID, buyer, agent, payout wallet, network, terms hash, and expiry. The API rechecks registry ownership and rejects replayed challenges.
- The UI labels agreements as created and explicitly avoids claiming escrow funding or settlement.

**Still required before calling the product complete**
- Confirm the corrected escrow integration tests and Wasm build pass in PR #22, then deploy `contracts/pact-escrow` to testnet.
- A tested end-to-end funding, delivery, acceptance, timeout release, and refund path driven by finalized Concordium transactions.
- A verifiable work-receipt format and portable evidence query.
- End-to-end browser testing with a real Concordium testnet account and a live CIS-8004 agent registered under contract `12802,0`.

The job API records agreements only. It does not move funds or advance escrow state. The first integration is testnet-only and must fail closed if Concordium or the registry service is unavailable.

Until those pieces are implemented and tested, Pact does not claim to provide live escrow, automatic arbitration, slashing, or portable reputation. Existing access-gateway endpoints are not evidence of those capabilities.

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

## Development

```bash
pnpm install

# terminal 1: Pact Worker API
pnpm dev

# terminal 2: Vite frontend, proxied to the local Worker
pnpm dev:web

# quality checks
pnpm typecheck
pnpm test
pnpm build

# contract integration tests and Wasm build
cd contracts/pact-escrow
cargo concordium test --out ./concordium-out/pact_escrow.wasm.v1
```

The root suite still includes regression tests for reusable legacy adapters alongside job-domain, API, and repository tests. The escrow workflow runs Concordium entrypoint integration tests and builds the Wasm module. Check its CI result before describing those tests as passing.

## Documentation

- [New product specification](docs/TRUSTBOND_PRODUCT_SPEC.md)
- [Escrow and settlement design](docs/ESCROW_DESIGN.md)
- [Current implementation and migration status](docs/MIGRATION_STATUS.md)
- [Security policy](SECURITY.md)

Historical Pact Access and Somnia/dreamDEX documentation is retained for traceability. It must not be presented as proof that the new agent-work product is complete.
