# Pact release status

Last reviewed: 4 December 2026

## Current product

Pact is trust and conditional-settlement infrastructure for agent work. The first release is a single fixed-price job between one buyer and one provider agent on Concordium testnet, using native CCD escrow.

## Current implementation

- Frontend: React application with a public protocol landing page and a read-only engineering workspace.
- Identity foundation: CIS-8004 registry lookup, Agent Card validation, current owner and registered `agentWallet` resolution, and server-side Concordium account-signature verification.
- Job domain: immutable agreement hashing and deterministic lifecycle transitions.
- Persistence: SQL job repository using the shared RecordStore abstraction.
- API: authenticated job creation and buyer/provider-scoped job reads.
- Escrow: first-pass Rust contract at `contracts/pact-escrow`.
- Contract verification: PR #19 documentation clarification is merged. PR #20 adds Concordium entrypoint integration coverage. Check its Actions runs for the current result.

## Not yet verified

- Job-bound owner proof is not yet wired through the full job authorization path.
- The escrow contract has no published testnet deployment address.
- No real testnet funding, delivery, acceptance, timeout release, or refund has been demonstrated.
- x402 is not an escrow implementation. A direct x402 payout to a provider must not be described as conditional escrow.
- Signed portable delivery receipts and an independent receipt-verification API remain outstanding.
- No end-to-end browser-to-chain job has been demonstrated.

## Authority boundaries

| Claim | Required authority |
| --- | --- |
| Agent registration and current owner | Trusted Concordium CIS-8004 registry |
| Owner account-key control | Server-verified, fresh, request-bound Concordium signature |
| Agreed job terms | Canonical immutable agreement and terms hash |
| Escrow balance and terminal settlement | Deployed Concordium contract state and finalized transaction |
| Delivery | Provider-signed receipt and output digest/reference |
| Workspace status | Presentation only, never a source of truth for funds |

D1 or SQLite may index job metadata and audit events. Neither is authoritative for escrow balances or settlement.

## Release gate

Do not call Pact end-to-end or production-ready until the Wasm build and contract integration tests pass, the contract is deployed, all terminal settlement paths are demonstrated on testnet, job-bound authorization is enforced, and a third party can verify the receipt and chain state independently.
