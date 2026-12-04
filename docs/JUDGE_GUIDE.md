<<<<<<< HEAD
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
=======
# Pact Access judge guide

## Ten-second pitch

Pact Access is a proof-gated gateway for paid APIs, datasets, and agent tools. The current CIS-8004 owner signs a request-bound Concordium challenge, then the agent pays from its registered agentWallet. Pact is designed to release the protected resource only after the exact CCD payment is finalized.

## What the proof establishes

The signature proves control of the Concordium account key that owns the active CIS-8004 agent. Pact binds that owner to the agent's on-chain agentWallet. This does not prove age, nationality, uniqueness, or another personal identity attribute. Do not describe this release as a zero-knowledge human-identity proof.

## Why the gate matters

A badge-only integration checks that an agent has a registry record. Pact adds a request-specific owner signature, re-checks the live owner and payment-wallet binding, requires the x402 payer to match that wallet, and holds the resource until settlement is finalized. The distinction is in the enforced access path, not a badge displayed in a UI.

## Current live state

- The product site and workspace are deployed at [pact-access.vercel.app](https://pact-access.vercel.app).
- The main access Worker and D1 are deployed. Owner challenge issuance, registry checks, and server-side Concordium signature verification have been exercised.
- A production invalid-signature request returned HTTP 401 and was recorded as blocked / invalid_signature.
- The full facilitator source passes TypeScript checks and Wrangler bundling, but the deployed endpoint remains a fail-closed placeholder.
- A valid public testnet badge, genuine owner signature, finalized CCD payment, CCDScan transaction link, and protected-resource delivery have not yet been demonstrated.

## Two-minute judge walkthrough

1. Open the live workspace and show its current payment status without presenting readiness as a completed payment.
2. Show how the owner challenge is tied to one request, seller, resource, agent, network, and registered payment wallet.
3. Show the server-side signature verifier and current registry re-checks.
4. Open the evidence register and distinguish deployed negative-signature evidence from local test fixtures.
5. Explain that the complete testnet demonstration must show a valid CIS-8004 badge, genuine owner signing, x402 settlement, finality, the transaction hash, and the exact protected bytes.

Do not use a synthetic signature, unit test, or simulated transaction as live chain evidence. The demo video and CCDScan transaction link remain pending.

## Stable denial codes

| Code | Meaning |
| --- | --- |
| OWNER_PROOF_REQUIRED | No verified owner-proof request is attached |
| ACCESS_REQUEST_EXPIRED | The owner-approved payment window expired |
| REGISTRY_UNAVAILABLE | The current owner and wallet binding could not be refreshed |
| REGISTRY_BINDING_CHANGED | The CIS-8004 owner or registered payment wallet changed |
| PAYER_AGENT_WALLET_MISMATCH | x402 payer differs from the registered agentWallet |
| PAYMENT_REQUIREMENTS_MISMATCH | Signed payment terms do not match seller configuration |
| PAYMENT_PENDING | Finality is unresolved. Retry the same request ID, never a second payment |
| PAYMENT_FINALITY_MISMATCH | The finalized chain item does not match the required CCD transfer |
| PROTECTED_RESOURCE_INTEGRITY_FAILED | Stored resource bytes do not match their SHA-256 digest |

## Failure cases

- Unknown, inactive, malformed, or untrusted badge: reject before issuing the owner challenge.
- Wrong owner, changed wallet, invalid Agent Card, or metadata hash mismatch: reject.
- Expired or replayed challenge, wrong account, or invalid Ed25519 signature: reject and record a coarse denial reason.
- Concordium RPC or registry outage: fail closed.
- Wrong x402 network, sender, recipient, amount, asset, or sponsor: reject.
- Pending or failed finality: keep the resource locked.
- Lost response after broadcast: reconcile the same transaction reference. Never request a second payment.
- Missing resource or SHA-256 mismatch: do not deliver bytes.

## Limitations and rollout

Pact proves account-key control and an agent-wallet binding. It does not establish one human per account, any real-world identity attribute, or agent safety. This release is testnet-only, native CCD-only, one-resource, and single-operator.

The mainnet path is staged: reproduce the full testnet flow first, review signer/key custody and payment recovery, configure the official mainnet registry and network, then run a monitored limited seller pilot with price caps and rollback controls.

See [the product specification](PACT_ACCESS_SPEC.md), [submission checklist](SUBMISSION.md), and [evidence register](../evidence/README.md) for the scope and verification boundary.
>>>>>>> origin/main
