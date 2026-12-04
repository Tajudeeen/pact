# Archived product specification: Pact Access

> Superseded by [TRUSTBOND_PRODUCT_SPEC.md](TRUSTBOND_PRODUCT_SPEC.md). This document describes the previous proof-gated resource gateway. Keep it for implementation history and for understanding the reusable Concordium owner-verification components. Do not use it as the current product definition.

Pact Access was a proof-gated resource gateway for autonomous agents. It checked a CIS-8004 agent's current owner and registered payment wallet before allowing a buyer to pay for and retrieve a protected resource.

The previous implementation established useful foundations:

- Trusted CIS-8004 registry resolution and Agent Card validation.
- Current owner and `agentWallet` binding.
- Short-lived, request-bound Concordium owner challenges.
- Server-side signature verification against fresh account credentials.
- x402 facilitator source and protected-resource payment coordination.

The previous product did not establish live escrow, portable reputation, or a human-identity ZK proof. Its owner signature demonstrated control of a Concordium account key only.

For current product scope, architecture, non-goals, and acceptance criteria, read [TRUSTBOND_PRODUCT_SPEC.md](TRUSTBOND_PRODUCT_SPEC.md). For escrow state transitions and security invariants, read [ESCROW_DESIGN.md](ESCROW_DESIGN.md).
