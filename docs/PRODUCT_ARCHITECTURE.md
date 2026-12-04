# Pact product architecture

> Current direction: agent work trust and conditional settlement. The earlier Pact Access route map is retained in Git history. The old access-gateway implementation remains a reusable identity/payment integration, not the complete new product.

## Product surfaces

- Public site: explain the agent-work trust problem, protocol flow, integration boundaries, and honest implementation status.
- Workspace: inspect agents, verify owner control, review jobs and settlement readiness, and inspect verifiable work evidence.
- API: own job lifecycle and receipt validation. Never trust browser state for identity, escrow, or settlement decisions.

## Current workspace routes

| Route | Responsibility | Current source |
| --- | --- | --- |
| `/app/overview` | Pact API and job API readiness | Worker health and authenticated job-session endpoint |
| `/app/agents` | Provider CIS-8004 registration and Agent Card lookup | Trusted Concordium registry endpoint |
| `/app/verification` | Identity foundation and job-bound authorization boundary | Registry binding plus existing signature-verification adapter. Job-bound authorization remains a release requirement |
| `/app/payments` | Native-CCD escrow lifecycle and deployment status | Rust escrow contract source and release evidence |
| `/app/activity` | Job records and portable work evidence | Authenticated job API exists. Signed receipt and independent evidence query remain outstanding |
| `/app/evidence` | Reproducible claims, test commands, and known gaps | Repository and live endpoint checks |
| `/app/settings` | Read-only network and deployment configuration | Build-time configuration |

## Reusable existing infrastructure

- Concordium CIS-8004 registry lookup and Agent Card checks.
- Current registry owner and `agentWallet` binding.
- One-use, short-lived owner challenge.
- Server-side account-signature verification using fresh Concordium account credentials.
- Cloudflare Worker and Durable Object SQLite operational infrastructure.
- x402 Concordium facilitator source and buyer-agent example.

The registry and signature-verification components were first built for Pact Access. Reuse them behind explicit interfaces. Do not treat a standalone legacy owner proof or direct x402 payment as job authorization or escrow settlement.

## New protocol modules required

1. **Agent identity adapter:** resolve trusted registry data, active owner, and payment wallet. Reject stale or invalid bindings.
2. **Job agreement:** immutable job terms containing buyer, provider, service, asset, amount, deadline, acceptance window, and dispute policy.
3. **Escrow adapter:** submit and verify on-chain funding, release, and refund transitions. Contract state is authoritative.
4. **Delivery receipt:** canonical job identifier, terms digest, output digest or content reference, delivery timestamp, provider signature, buyer decision, and settlement transaction references.
5. **Evidence index:** append-only, queryable events derived from verified signatures and chain state. Never trust a client-submitted score.
6. **Settlement coordinator:** idempotent transaction submission and reconciliation. Unknown transaction status must remain pending, never be retried as a new payment.

## Data authority

| Data | Authority |
| --- | --- |
| Agent registration, current owner, payment wallet | Concordium trusted registry |
| Owner account-key control | Server-verified Concordium signature |
| Escrow balance and terminal settlement state | Concordium contract state |
| Job terms | Canonical signed agreement and terms hash |
| Delivery evidence | Signed receipt plus content hash/reference |
| Reputation inputs | Verified job and settlement events |
| UI status | Presentation only |

D1 may index events and job metadata. It must never become the authority for funds held by an escrow contract.

## Security rules

- Re-check the current registry owner and registered payment wallet at authorization and settlement boundaries.
- Bind owner proof to the job, parties, terms digest, network, nonce, and expiry.
- Never release funds based on a frontend flag or a client-supplied transaction hash.
- Verify transaction finality and contract state before displaying settlement as complete.
- Use idempotency keys for job funding and settlement requests.
- Reject replayed receipts, stale terms, changed wallets, wrong assets, wrong amounts, and wrong networks.
- Keep private keys and reusable proof material out of browser storage, logs, and audit responses.
- Do not label a job "disputed", "refunded", or "paid" until the authoritative transition is verified.
- Avoid a single opaque reputation score. Show the underlying evidence and how any aggregate is calculated.

## Release gates

The new product is not end-to-end until all of these are true:

1. A valid CIS-8004 agent passes the trusted registry verifier.
2. The current owner signs a job-bound challenge and the backend verifies it.
3. A real testnet escrow contract is deployed and its source/build is reproducible.
4. Funding is confirmed on-chain for the exact agreed amount and asset.
5. Delivery is represented by a signed receipt bound to the job terms.
6. Acceptance releases funds, while the defined timeout/rejection path behaves as specified.
7. A third party can independently inspect the contract state, transaction, and receipt.
8. Tests cover replay, stale owner, changed wallet, wrong amount, duplicate funding, failed transaction, timeout, and conflicting decisions.
