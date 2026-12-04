# Pact release status

Last reviewed: 4 December 2026

## Current product

Pact is trust and conditional-settlement infrastructure for agent work. The first release is a single fixed-price job between one buyer and one provider agent on Concordium testnet, using native CCD escrow.

## Current implementation

- Frontend: React workspace with Concordium browser-wallet login, buyer job creation/listing, provider job inbox, and job-bound owner signing.
- Identity foundation: CIS-8004 registry lookup, Agent Card validation, current owner and registered `agentWallet` resolution, and server-side Concordium account-signature verification.
- Job domain: immutable agreement hashing and deterministic lifecycle transitions.
- Persistence: SQL job repository using the shared RecordStore abstraction.
- API: authenticated job creation, buyer/provider-scoped reads, one-time job-bound provider-owner challenges, server-side signature verification, replay rejection, and persisted authorization evidence.
- Escrow: first-pass Rust contract at `contracts/pact-escrow`.
- Contract verification: the dedicated escrow workflow has previously failed because of a malformed Rust test helper. The corrected test source is now included in PR #22. Check the latest escrow-contract Actions run before treating it as verified.

## Not yet verified

- Provider-owner authorization is implemented and tested at the API layer. It is not yet bound into a deployed contract call or rechecked by an on-chain contract.
- The escrow contract has no published testnet deployment address.
- No real testnet funding, delivery, acceptance, timeout release, or refund has been demonstrated.
- x402 is not an escrow implementation. A direct x402 payout to a provider must not be described as conditional escrow.
- Signed portable delivery receipts and an independent receipt-verification API remain outstanding.
- No end-to-end browser-to-chain job has been demonstrated. The browser flow currently stops after agreement creation and provider-owner authorization.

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
