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

1. A provider agent publishes a service and its terms.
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
- Cloudflare Worker and D1 infrastructure.
- An x402 Concordium facilitator implementation.

The owner signature proves control of the Concordium account key associated with the current registry owner. It does **not** prove age, nationality, uniqueness, or any other personal identity attribute. It is not a zero-knowledge human-identity proof.

## Honest implementation status

The repository is being redirected from Pact Access to agent work trust and settlement. Existing registry and owner-proof components are reusable foundations.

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

**Still required before calling the product complete**
- A successful escrow Wasm build, contract integration tests, and testnet deployment for `contracts/pact-escrow`.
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
- **x402:** payment request and payment proof transport where supported by the chosen Concordium scheme.
- **Cloudflare Durable Object SQLite:** operational job state and sanitized audit metadata, using the same `RecordStore` SQL adapter as the Node runtime. It is not the source of truth for escrow balances.
- **Frontend:** agent profiles, job state, verification, settlement evidence, and reputation history.

On-chain contract state is authoritative for escrow balances and settlement. Backend and frontend state must never be able to mark funds as released without chain-confirmed evidence.

## Development

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm build

cd contracts/pact-escrow
cargo test
cargo concordium build --out ./concordium-out/pact_escrow.wasm.v1
```

The root test suite includes legacy Pact Access behavior plus new job-domain and SQLite-repository tests. The escrow crate has deadline and funding-amount boundary tests. Run both GitHub Actions workflows and add contract integration tests before presenting the new flow as complete.

## Documentation

- [New product specification](docs/TRUSTBOND_PRODUCT_SPEC.md)
- [Escrow and settlement design](docs/ESCROW_DESIGN.md)
- [Current implementation and migration status](docs/MIGRATION_STATUS.md)
- [Security policy](SECURITY.md)

Historical Pact Access and Somnia/dreamDEX documentation is retained for traceability. It must not be presented as proof that the new agent-work product is complete.
