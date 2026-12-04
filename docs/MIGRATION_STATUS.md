# Pact migration status

## Direction change

The product is moving from Pact Access, a proof-gated resource gateway, to Pact, trust and conditional-settlement infrastructure for agent work.

Work is happening on branch `trustbond-agent-commerce`. The original `main` branch is preserved while the new direction is developed.

## Reusable

- Concordium CIS-8004 registry lookup.
- Agent Card and metadata validation.
- Current owner and `agentWallet` binding.
- One-use owner challenge.
- Server-side account-signature verification.
- Cloudflare Worker and D1 infrastructure.
- x402 facilitator source and buyer-agent example.

## Must be built

- Job agreement schema and canonical terms hashing.
- Job lifecycle API and state machine.
- Concordium escrow contract.
- x402 funding path that deposits into escrow rather than paying the provider directly.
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
3. Define and test the job agreement and state machine.
4. Implement and test the escrow contract.
5. Connect x402 to the contract funding method.
6. Add signed receipts and evidence indexing.
7. Run a full testnet transaction and verify it independently.
8. Update the demo and submission claims only after evidence exists.
