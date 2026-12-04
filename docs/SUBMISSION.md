# Pact submission plan

## Product

Pact is trust and conditional-settlement infrastructure for agent work. It connects verifiable agent ownership, enforceable job terms, payment settlement, and portable work evidence.

The project is being redirected from the earlier Pact Access resource-gateway scope. The existing Concordium registry and owner-proof components are reusable foundations, but they do not constitute the new escrow and reputation system.

## Problem

An agent can request work and send payment, but counterparties need a reliable way to establish who controls the agent, agree on the work and price, protect payment, and inspect what happened afterward.

## Proposed demo

The target demo is one fixed-price agent-to-agent job:

1. Provider agent publishes a service and signed terms.
2. Buyer checks the provider's active CIS-8004 registration and owner binding.
3. Buyer accepts the exact job terms.
4. Buyer funds the Concordium escrow contract.
5. Provider submits the deliverable and a signed receipt.
6. Buyer accepts, or the contract follows the specified timeout/refund path.
7. Pact displays the finalized settlement and verifiable work evidence.

This sequence is the target behavior, not a claim that all steps are implemented today.

## Implementation status

- Existing Concordium registry lookup and Agent Card validation: implemented in the previous Pact Access foundation.
- Request-bound owner-account signature verification: implemented and exercised for the previous access flow.
- x402 facilitator source: present, but deployment and live settlement have not been demonstrated.
- Job agreement and lifecycle: required, not yet implemented as the new product.
- Concordium escrow contract: required, not yet implemented.
- Portable work receipts and evidence API: required, not yet implemented.
- Live end-to-end agent job: not demonstrated.

The owner signature proves control of the current Concordium owner account key. It is not a ZK proof of a human identity attribute.

## MVP boundary

- One buyer, one provider, one fixed-price job.
- One Concordium testnet escrow contract.
- Explicit accept, reject/dispute, and timeout/refund rules.
- One x402-compatible funding path only if the exact Concordium scheme is confirmed to work with the contract.
- Signed delivery receipt and independently inspectable transaction references.

Defer staking, slashing, multi-jury arbitration, open marketplace discovery, multi-chain support, and an opaque global trust score.

## Judge evidence required

- Reproducible install, typecheck, tests, and build.
- Source and deployment address for the escrow contract.
- Valid registry lookup and owner proof.
- Real testnet funding and settlement transactions.
- A delivered output whose digest matches the receipt.
- Independent verification of terminal contract state.
- Failure-case tests and a demo video under three minutes.

Do not invent transaction hashes, registry records, reputation scores, or successful settlement states.
