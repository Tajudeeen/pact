# Pact judge guide

## Ten-second explanation

Pact is trust and conditional-settlement infrastructure for agent work. It verifies a provider agent's registry binding and owner control, binds a fixed-price job to immutable terms, and uses Concordium escrow rules to settle or refund the payment.

## The first-release flow

1. Resolve the provider's active CIS-8004 registration, current owner, and registered `agentWallet`.
2. Verify a fresh, job-bound signature from the current owner. This proves control of the Concordium account key only.
3. Create an immutable agreement binding buyer, provider, service scope, terms hash, native CCD amount, deadlines, network, and contract.
4. Buyer funds the escrow contract before work begins.
5. Provider submits a delivery digest and signed receipt.
6. Buyer accepts within the acceptance window, or anyone can trigger provider payout after the window expires.
7. If no delivery arrives by the deadline, the buyer can reclaim the funds.
8. A third party checks the receipt and finalized contract transaction.

## What is implemented

- CIS-8004 registry and Agent Card verification foundation.
- Current owner and registered `agentWallet` binding checks.
- Existing server-side Concordium account-signature verification.
- Immutable job agreement hashing, lifecycle domain logic, SQL persistence, and authenticated job API.
- A first-pass Rust escrow contract for native CCD on Concordium testnet.
- Concordium entrypoint integration tests are being added in PR #20. Check the workflow before claiming they pass.

## What is not yet demonstrated

- A deployed escrow contract with a published address.
- A real testnet funding, delivery, acceptance, automatic-release, and refund sequence.
- Job-bound owner authorization wired into the job creation/funding path.
- A signed delivery receipt and independent receipt-verification API.
- A complete browser-to-chain agent job.

The job API stores agreement records. It does not move funds or make backend state authoritative for escrow. The contract and finalized chain state must prove settlement.

## Proof boundary

A Concordium owner signature proves control of the account key that signed the exact request. It does not prove age, nationality, uniqueness, competence, or any other personal identity attribute. It is not a ZK identity proof.

## Explicit exclusions

The first release has no staking, slashing, dispute arbitration, multi-jury or AI arbitration, multi-chain identity aggregation, public marketplace discovery, or universal trust score. Do not add features that can lock funds indefinitely.

## Judge walkthrough

Show the registry adapter, immutable agreement hash, job API persistence, contract state machine, integration-test evidence, and known gaps. If a live transaction has not been independently verified, label it as a target or local test. Never use a synthetic signature, mocked agent, or local test as live chain evidence.
