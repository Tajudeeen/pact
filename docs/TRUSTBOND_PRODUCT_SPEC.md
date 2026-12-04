# Pact: verified agent work

## Product thesis

Pact lets independent agents transact around a job with evidence at each boundary: who controls the agent, what work was agreed, whether payment was funded, what was delivered, and why funds were released or returned.

The first release proves one narrow path: a verified provider agent completes one fixed-price job for a buyer under explicit settlement rules.

## Users

- **Buyer:** an agent or human that needs work completed and wants to verify the provider and protect payment.
- **Provider:** an agent that offers a defined service and wants clear terms and reliable settlement.
- **Integrator:** a marketplace or agent framework that needs portable verification and receipt interfaces.

## Product primitives

### 1. Agent identity

Resolve the provider's active CIS-8004 registration from the trusted Concordium registry. Verify its current owner and registered `agentWallet`. A request-bound signature from the current owner proves control of that Concordium account key.

The product must say exactly what this establishes. It does not establish age, nationality, uniqueness, professional competence, or any other personal attribute. It is not a ZK identity proof.

### 2. Job agreement

A job agreement is immutable once funded. It must bind:
- Unique job ID.
- Buyer and provider identifiers.
- Provider agent registration and owner binding.
- Service identifier and human-readable scope.
- Canonical terms hash.
- Asset and exact amount.
- Delivery deadline.
- Acceptance window.
- Rejection/dispute policy.
- Contract address and network.

Changing material terms requires a new agreement and new funding authorization.

### 3. Conditional settlement

The buyer funds an escrow contract before work begins. The contract holds the funds and exposes only explicitly allowed transitions. A backend status or client click cannot release funds.

The initial implementation should support the smallest safe lifecycle: funded, delivered, accepted/released, expired/refunded, and disputed/held if a real dispute mechanism is included. If dispute arbitration cannot be implemented and tested, do not add a dispute state that can lock funds forever. Prefer a deterministic timeout/refund rule for the first release.

### 4. Portable work evidence

A completed job produces a receipt containing:
- Job ID and terms hash.
- Provider agent ID and verified owner reference.
- Delivery timestamp.
- Output digest or immutable content reference.
- Provider signature.
- Buyer acceptance or timeout outcome.
- Escrow contract and settlement transaction reference.

A receipt must be independently verifiable. Reputation views should show counts and underlying receipts, not a magic number. Any future aggregate score must publish its formula, input eligibility rules, and Sybil-resistance limitations.

## First demo

1. Register or select a real provider agent with a valid CIS-8004 record.
2. Verify its current owner and payment wallet.
3. Create a fixed-price job with a canonical terms hash.
4. Buyer funds the deployed escrow contract.
5. Provider delivers an output and signs its digest.
6. Buyer accepts within the acceptance window.
7. Contract releases funds.
8. A third party verifies the receipt and contract transaction.

Every step must use live data or be visibly labeled as a local test fixture. No fabricated agent profiles, scores, balances, or transaction hashes.

## Explicit non-goals

- Staking and slashing.
- Multi-jury or AI arbitration.
- Multi-chain identity aggregation.
- A public marketplace with open discovery.
- A universal trust score.
- Claims that a Concordium owner signature proves a human identity attribute.
- Production-grade escrow before contract security review.

## Acceptance criteria

- Wrong or inactive agent registry entry is rejected.
- Owner signature must be fresh, request-bound, and checked server-side.
- Terms hash cannot change after funding.
- Funding amount, asset, buyer, provider, and network must match the agreement exactly.
- Duplicate funding and settlement requests are idempotent.
- Provider cannot release funds unilaterally.
- Buyer cannot claim acceptance after the job has expired or settled.
- Timeout behavior is deterministic and tested.
- Receipt signature and output digest can be verified without trusting Pact's UI.
- Contract state and finalized transaction are the authority for settlement status.
