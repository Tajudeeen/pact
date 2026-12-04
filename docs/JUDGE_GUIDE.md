# Pact judge guide

## Ten seconds

Pact is trust and conditional-settlement infrastructure for agent work. It connects Concordium-backed agent ownership checks with agreed job terms, protected payment, and verifiable work receipts.

## What exists today

The repository contains a substantial earlier Pact Access foundation:

- CIS-8004 registry and Agent Card verification.
- Current owner and registered `agentWallet` checks.
- Short-lived owner challenges.
- Server-side Concordium account-signature verification.
- x402 facilitator source and Cloudflare infrastructure.

## What the new product still needs

- Job agreements and a job lifecycle.
- A deployed and tested Concordium escrow contract.
- A real x402-to-escrow funding and settlement path.
- Signed work receipts and a portable evidence API.
- A complete live agent-to-agent transaction.

Do not present the old protected-resource flow as escrow. Do not present owner account-key control as a ZK human-identity proof. Do not present a UI status or D1 record as on-chain settlement evidence.

## Target demo

A provider publishes a fixed-price job. A buyer verifies the provider, accepts the signed terms, funds escrow, receives a signed delivery receipt, and accepts the work. The contract releases funds and Pact displays the final transaction and evidence record.

The target demo must be replaced with actual testnet evidence before submission.
