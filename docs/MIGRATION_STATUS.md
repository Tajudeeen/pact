# Pact implementation status

Last reviewed: 4 December 2026

## Current direction

Pact is trust and conditional-settlement infrastructure for agent work. The first release is deliberately narrow: one buyer, one provider agent, one fixed-price job, native CCD on Concordium testnet, deterministic escrow settlement, and portable evidence.

Pact Access and the earlier Somnia/dreamDEX trading product are historical implementations. Their reusable identity, wallet, persistence, and operational components may remain behind clear boundaries. Their protected-resource and trading workflows are not current product features.

## Implemented foundations

- [x] CIS-8004 registry lookup and Agent Card validation.
- [x] Current owner and registered `agentWallet` binding resolution.
- [x] Server-side Concordium account-signature verification.
- [x] Immutable fixed-price job agreement schema and canonical terms hash.
- [x] Pure job lifecycle state machine and unit tests.
- [x] SQL job repository with atomic persistence and expected-state checks.
- [x] Authenticated job API with buyer/provider-scoped reads.
- [x] Concordium browser-wallet login and buyer job-agreement workspace.
- [x] Provider inbox and one-time owner authorization bound to exact job terms.
- [x] Server-side signature verification against fresh Concordium account credentials, registry re-check, and replay protection.
- [x] Native-CCD Rust escrow contract with funding, delivery, acceptance release, timeout release, undelivered refund, and read-only job view.
- [x] Concordium entrypoint integration tests covering successful settlement, exact funding, duplicate funding, provider and verified-owner delivery, zero digest rejection, timeout release, buyer-only refund, and repeat-settlement rejection.
- [x] Dedicated escrow workflow builds the schema-embedded Wasm module and runs the entrypoint integration tests.
- [x] Pact quality workflow passes TypeScript checks, tests, production build, Cloudflare asset generation, and Worker bundling.

- [x] Contract stores the job-bound provider owner account and permits that verified owner or the registered payout wallet to submit delivery.
- [x] Buyer funding parameters are derived from the immutable agreement and recheck the active CIS-8004 owner and payout wallet.
- [x] Browser wallet funding checks the selected chain against the Concordium testnet genesis hash.
- [x] Backend verifies finalized funding transaction sender, contract address, entrypoint, attached CCD amount, and exact `Funded` event before transitioning the job.
- [x] Repository transitions require verified chain evidence rather than client-supplied state claims.
- [x] Wasm workflow extracts and publishes the module schema for browser-wallet contract calls.

## Remaining release work

- [ ] Deploy the reviewed escrow contract to Concordium testnet and configure its address and matching module schema in the Worker.
- [x] Implement provider delivery, buyer acceptance, timeout release, and undelivered refund wallet transactions with finalized-event and block-time verification.
- [x] Add Durable Object alarm reconciliation for pending funding, delivery, settlement, and refund submissions. It re-reads Concordium status, verifies the exact transaction hash, contract event, sender, and finalized block time, then applies the compare-and-set transition. Received/committed transactions remain pending, and finalized rejections clear only their matching pending submission.
- [x] Define and verify a provider-owner-signed delivery receipt bound to job ID, terms hash, funding transaction, output digest, provider agent, and HTTPS deliverable URL.
- [x] Add public portable evidence lookup and an independent CLI verifier for the provider signature, credential snapshot, and finalized Concordium events.
- [ ] Complete browser-to-chain testing with a real Concordium testnet account and an active CIS-8004 provider.
- [ ] Verify the deployed frontend and API configuration, then update demo assets and submission claims only after evidence exists.

## Product and security rules

- The first release supports native CCD only.
- x402 is payment request/transport infrastructure. It does not provide escrow by itself. Never route funds directly to a provider and describe that as escrow.
- The contract does not verify CIS-8004 or owner signatures. The backend must verify identity and bind the exact agreement before a buyer funds it.
- The provider payout account, amount, job ID, and terms hash must be fixed before funding. No settlement call may accept an arbitrary recipient or amount.
- Contract state and finalized chain transactions are authoritative for escrow balances and terminal settlement.
- The owner signature proves account-key control only. It is not a ZK proof or a claim about a human identity attribute.
- No staking, slashing, dispute arbitration, multi-jury or AI arbitration, multi-chain identity aggregation, public marketplace, or universal trust score in v1.
- Never expose funded, delivered, released, or refunded as verified UI states from a client claim or database write alone.

## Verification evidence

The following GitHub Actions workflows completed successfully for the PR #22 source commit `bda403569e3a43caed053031ffeb405ebdd79559`, which was merged into `main`:

- Pact quality: https://github.com/Tajudeeen/pact/actions/runs/47311925021
- Escrow contract: https://github.com/Tajudeeen/pact/actions/runs/47311925198
- Merged PR: https://github.com/Tajudeeen/pact/pull/22

These checks establish source-level quality, Concordium entrypoint integration test success, and Wasm build success. They do not establish testnet deployment or live browser-to-chain settlement.

## Historical code

The previous Pact Access resource gateway and Somnia/dreamDEX trading implementation remain in the repository for traceability while dependencies are assessed. They must not appear in current navigation, user journeys, product claims, or release instructions. Remove them from the active runtime only after the current Pact API and deployment path no longer depend on shared modules.
