# Pact migration status

## Direction change

The product is moving from Pact Access, a proof-gated resource gateway, to Pact, trust and conditional-settlement infrastructure for agent work.

The TrustBond direction has been merged into `main`. Follow-up engineering is tracked on branch `trustbond-job-persistence`.

## Reusable

- Concordium CIS-8004 registry lookup.
- Agent Card and metadata validation.
- Current owner and `agentWallet` binding.
- One-use owner challenge.
- Server-side account-signature verification.
- Cloudflare Worker and Durable Object SQLite infrastructure.
- x402 facilitator source and buyer-agent example.

## Must be built

- [x] Pure job agreement schema, canonical terms hashing, and immutable agreement object.
- [x] Pure job lifecycle state machine with explicit funding, delivery, acceptance, release, auto-release, refundable, and refund transitions.
- [x] Unit tests for deterministic hashes, invalid terms, transition ordering, deadline enforcement, and non-mutating transitions.
- [x] SQLite job repository with atomic transactions and expected-state compare-and-set transitions.
- [x] Existing SQL repository can run on the Cloudflare Durable Object SQLite adapter through `RecordStore`; a separate D1 adapter is not part of this deployment architecture.
- [ ] Authenticated job lifecycle API and job-bound owner proof.
- [x] First-pass Concordium Rust escrow contract added with CCD funding, provider-only delivery, buyer acceptance release, acceptance-timeout release, undelivered-job refund, job views, and events. Wasm build and integration tests are still pending.
- [ ] x402 funding path that deposits into escrow rather than paying the provider directly.
- Signed delivery receipt format.
- Portable evidence query and verification.
- End-to-end tests and a live testnet demo.

## Must not be carried forward as product claims

- Protected-resource delivery as the core product.
- "Verified human" or "ZK identity" claims.
- Live x402 settlement claims while the facilitator is not deployed and configured.
- Escrow claims before a contract is deployed and tested.
- Reputation scores without verified receipt inputs.

## Migration order

1. Reposition public site, README, judge guide, and workspace language.
2. Keep existing owner verification as the identity adapter.
3. Define and test the job agreement and state machine. (Pure domain model and unit tests added. Persistence and API remain outstanding.)
4. Implement and test the escrow contract. (Initial Rust implementation added. Build and contract integration tests are the next gate.)
5. Connect x402 to the contract funding method.
6. Add signed receipts and evidence indexing.
7. Run a full testnet transaction and verify it independently.
8. Update the demo and submission claims only after evidence exists.


## Current engineering checkpoint

The new pure domain module lives at `server/jobs/domain.ts`. It validates the fixed-price agreement, hashes a canonical ordered representation of the terms with SHA-256, freezes the agreement object, and exposes an explicit transition function. The transition function rejects invalid state changes, expired or premature deadline actions, malformed delivery digests, missing transaction references, and out-of-order events.

The domain unit suite lives at `tests/job-domain.test.ts`. SQLite persistence and compare-and-set tests live at `tests/job-repository.test.ts`. Both suites are committed but must pass CI before this milestone is considered verified. This module is not yet connected to persistence, HTTP routes, Concordium owner-proof authorization, or a deployed escrow contract. Transaction references passed to the pure state machine are data inputs, not independently verified chain evidence. Production state changes must be driven by contract-confirmed events.

The shared SQL job repository lives at `server/jobs/repository.ts`. It stores canonical agreement snapshots and lifecycle state, indexes jobs by buyer and provider agent, and serializes transitions inside the existing `RecordStore.atomic` transaction boundary. Updates include the expected current status and terms hash, so stale callers cannot silently overwrite a newer state. The adapter re-computes the agreement hash before insertion. It is not yet wired into HTTP routes. In Cloudflare, the repository can use the existing `DurableSqlDatabase` through the shared `RecordStore` abstraction.


The escrow crate is at `contracts/pact-escrow`. It is intentionally limited to native CCD on Concordium testnet. The buyer is derived from the funding transaction sender. The provider payout account, job ID, terms commitment, provider-agent commitment, amount, and deadlines are stored on-chain. The contract does not verify CIS-8004 or owner proof itself. Backend verification must happen before funding, and the terms hash must be bound to the exact agreement in the integration layer.
