# Pact release status

Last reviewed: 4 December 2026

## Current product

Pact is trust and conditional-settlement infrastructure for agent work. The first release is a single fixed-price job between one buyer and one provider agent on Concordium testnet, using native CCD escrow.

## Implemented and verified in CI

- React workspace with Concordium browser-wallet login, buyer job creation/listing, provider job inbox, and job-bound owner signing.
- CIS-8004 registry lookup, Agent Card validation, current owner and registered `agentWallet` resolution.
- Server-side Concordium account-signature verification against fresh account credentials.
- Immutable job agreement hashing and deterministic job lifecycle domain logic.
- SQL job repository using the shared RecordStore abstraction.
- Authenticated job creation and buyer/provider-scoped reads.
- One-time provider-owner authorization challenges bound to exact job terms, server-side signature verification, registry re-check, replay rejection, and persisted authorization evidence.
- Native-CCD escrow contract with `fund`, `deliver`, `accept`, `auto_release`, `refund_undelivered`, and `view` entrypoints.
- Concordium entrypoint integration tests covering the principal successful and rejected settlement paths.
- Pact quality workflow and escrow-contract workflow passed for the PR #22 source commit, merged into main.

CI evidence:
- Pact quality: https://github.com/Tajudeeen/pact/actions/runs/47311925021
- Escrow contract: https://github.com/Tajudeeen/pact/actions/runs/47311925198
- PR #22: https://github.com/Tajudeeen/pact/pull/22

- Buyer funding parameters are prepared from the immutable agreement and a fresh CIS-8004 owner/payout-wallet resolution.
- Browser wallet submission is guarded by a selected-chain genesis-hash check against Concordium testnet.
- Backend funding confirmation verifies the finalized transaction sender, target contract, entrypoint, attached amount, and exact `Funded` event before changing the job projection.
- Repository transitions reject state changes without verified transaction and event evidence.
- The escrow workflow now extracts the module schema alongside the Wasm artifact for wallet calls.

## Not yet verified

- No published Concordium testnet escrow module reference or contract address. Funding remains disabled until these values and the matching module schema are configured.
- No real browser-submitted funding transaction or finalized funding event against the deployed Pact contract.
- No live delivery, buyer acceptance, timeout release, or refund transaction demonstrated on testnet.
- No durable background reconciliation for transactions that finalize after a browser session ends.
- No provider-signed portable delivery receipt for the current TrustBond job flow.
- No independent receipt-verification endpoint for TrustBond jobs.
- No complete browser-to-chain job demonstrated with a real testnet account and active CIS-8004 provider.
- Production API and frontend routing still require a final deployment/configuration review.

The Vercel bot reported that one PR deployment hit the free daily deployment limit. A separate preview deployment was marked ready. Treat the preview as a review environment, not proof of production release.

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

## Release sequence

1. Deploy the reviewed Wasm artifact to testnet and verify the module reference and contract address.
2. Implement browser contract calls using the deployed contract schema.
3. Reconcile finalized chain transactions and contract events into the job projection.
4. Implement provider-signed delivery receipts and independent verification.
5. Complete the full buyer/provider browser journey against a live CIS-8004 registration.
6. Verify production routing, environment configuration, and user-facing status claims.
7. Record reproducible testnet evidence and prepare the demo.

## Release gate

Do not call Pact end-to-end or production-ready until the contract is deployed, all terminal settlement paths are demonstrated on testnet, job-bound authorization is enforced before funding, chain reconciliation is independently checked, and a third party can verify the receipt and chain state.
