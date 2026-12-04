# Pact implementation status

## Current direction

Pact is trust and conditional-settlement infrastructure for agent work. The first release is deliberately narrow: one buyer, one provider agent, one fixed-price job, native CCD on Concordium testnet, deterministic escrow settlement, and portable evidence.

Pact Access and the earlier Somnia/dreamDEX trading product are historical implementations. Their useful identity, wallet, persistence, and operational components may be reused behind clear boundaries. Their protected-resource and trading workflows are not current product features.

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
- [x] First-pass native-CCD Rust escrow contract.
- [x] Dedicated escrow workflow for native contract tests and Wasm build.
- [ ] Confirm PR #20 Concordium entrypoint integration tests and Wasm build pass.

## Remaining release work

- [ ] Reconcile job funding and settlement only from verified contract events and finalized transactions.
- [ ] Reconcile the job API lifecycle only from verified contract events and finalized transactions.
- [ ] Deploy the escrow contract to Concordium testnet and publish its address/module reference.
- [ ] Demonstrate exact funding, provider delivery, buyer acceptance, acceptance-timeout release, and undelivered refund.
- [ ] Define and verify the provider-signed delivery receipt.
- [ ] Add portable evidence lookup and independent receipt verification.
- [ ] Complete browser-to-chain testing with a real Concordium account and active CIS-8004 provider.
- [ ] Update demo assets and submission claims only after evidence exists.

## Product rules

- The contract supports native CCD only in the first release.
- x402 is payment request/transport infrastructure. It does not provide escrow by itself. Do not route funds directly to the provider and call it escrow.
- The contract does not verify CIS-8004 or owner signatures. The backend must verify identity and bind the exact agreement before funding.
- Contract state and finalized chain transactions are authoritative for escrow balances and terminal settlement.
- The owner signature proves account-key control only. It is not a ZK proof or a claim about a human identity attribute.
- No staking, slashing, dispute arbitration, multi-jury or AI arbitration, multi-chain identity aggregation, public marketplace, or universal trust score in v1.

## Historical code

The previous Pact Access resource gateway and Somnia/dreamDEX trading implementation remain in the repository for traceability while their dependencies are assessed. They must not appear in current navigation, user journeys, product claims, or release instructions. Remove them from the active runtime only after the current Pact API and deployment path no longer depend on their shared modules.
