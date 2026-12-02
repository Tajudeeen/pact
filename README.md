# Pact Access

Proof-gated access for autonomous agents.

Pact is a Concordium-based access gateway designed to put account-owner authorization and exact CCD payment in front of protected APIs, datasets, and agent tools. Its main access API is deployed and has passed a production invalid-signature test. The full badge-to-payment-to-delivery path is not yet demonstrated.

**Live workspace:** [pact-access.vercel.app](https://pact-access.vercel.app)  
**Source:** [Tajudeeen/pact](https://github.com/Tajudeeen/pact)  
**Demo video:** Pending. No public end-to-end recording is available yet.  
**Testnet transaction:** Pending. No genuine Pact payment has been demonstrated yet.

## The problem

An autonomous agent can call an API, but a seller still needs a reliable way to decide which agent may use a paid resource. A self-declared profile badge can be copied or misrepresented. Collecting identity documents from every agent owner creates a different privacy and onboarding problem.

## Intended request flow

1. A buyer agent requests a protected resource.
2. Pact checks its active CIS-8004 registration and resolves the current owner and registered agentWallet.
3. The owner signs a short-lived, request-bound challenge with Concordium Browser Wallet.
4. Pact verifies the signature against fresh finalized Concordium account credentials and re-checks the registry binding.
5. The buyer pays through Concordium's official Exact x402 scheme, using the registered agentWallet.
6. Pact releases the protected bytes only after the CCD transaction is finalized and the sender, seller, amount, and asset match the request.

The owner signature proves control of a Concordium account key. It does not prove age, nationality, uniqueness, or another personal identity attribute. Pact does not claim to be a zero-knowledge human-identity verifier.

## What makes the gate different

A badge-only check can establish that an agent has a registry record. Pact is designed to enforce a request-specific authorization and payment sequence:

- It resolves the active CIS-8004 owner and payment wallet from the trusted registry.
- The current owner signs a fresh challenge tied to the request, seller, resource, agent, wallet, and network.
- The x402 payer must match the agent's registered agentWallet.
- The registry binding is checked again before payment and settlement.
- The protected resource stays locked until a matching CCD transfer is finalized.

These are the intended trust boundaries. The complete live sequence is still awaiting a valid badge, genuine owner signature, finalized testnet payment, and verified resource delivery. See [the evidence register](evidence/README.md).

## Seller quickstart

The first-release integration is designed around one canonical protected resource. Once the facilitator is deployed and configured, upload it through the authenticated PUT /api/access/resources endpoint, then proxy the seller's route through Pact. A Hono proxy example is in [docs/SELLER_QUICKSTART.md](docs/SELLER_QUICKSTART.md).

~~~ts
const PACT_RESOURCE_URL =
  "https://pact-access.vercel.app/api/access/resource";

app.get("/reports/premium", async (c) => {
  const headers = new Headers();

  for (const name of ["X-PACT-ACCESS-REQUEST", "PAYMENT-SIGNATURE"]) {
    const value = c.req.header(name);
    if (value) headers.set(name, value);
  }

  const upstream = await fetch(PACT_RESOURCE_URL, {
    method: "GET",
    headers,
    redirect: "manual",
  });

  return new Response(upstream.body, {
    status: upstream.status,
    headers: upstream.headers,
  });
});
~~~

Forward the request ID and x402 signature without modifying them. Preserve Pact's response status and headers so the buyer can handle the payment challenge and the payment receipt. Do not serve a second, unprotected copy of the same resource.

## Current implementation status

| Component | Status | Evidence |
| --- | --- | --- |
| Product site and workspace | Deployed | [Live app](https://pact-access.vercel.app) |
| Main access Worker and D1 | Deployed and exercised | Owner challenges, registry checks, and server-side signature verification |
| Invalid owner signature | Rejected in production | HTTP 401, recorded as blocked / invalid_signature |
| x402 facilitator | Built, not yet deployed | TypeScript check and Wrangler bundle have passed |
| Valid public CIS-8004 badge | Not yet demonstrated | Sample badges checked so far failed official verification |
| Genuine owner signature | Not yet demonstrated | Requires a valid badge and the owner's wallet |
| Finalized CCD payment and resource delivery | Not yet demonstrated | No verified transaction hash or delivered-resource receipt |

The facilitator deployment and testnet setup steps are in [docs/PC_CHECKLIST.md](docs/PC_CHECKLIST.md). The facilitator remains fail-closed until it is deployed and configured. Do not treat the live workspace's payment-readiness view as proof of a payment.

## Stable denial and state codes

The protected-resource API returns machine-readable code values. The following are the key responses a seller or buyer integration should handle.

| Code | HTTP | Meaning |
| --- | ---: | --- |
| OWNER_PROOF_REQUIRED | 403 | No verified owner-proof request is attached |
| ACCESS_REQUEST_EXPIRED | 410 | The proof window expired before payment started |
| REGISTRY_UNAVAILABLE | 503 | Pact could not refresh the current registry binding |
| REGISTRY_BINDING_CHANGED | 403 | The owner or registered payment wallet changed |
| PAYER_AGENT_WALLET_MISMATCH | 403 | The x402 sender differs from the registered agentWallet |
| PAYMENT_REQUIREMENTS_MISMATCH | 402 | Signed x402 terms differ from the configured network, asset, price, payee, or sponsor |
| PAYMENT_PENDING | 202 | Finality is not yet confirmed. Retry the same request ID and do not pay again |
| PAYMENT_FINALITY_MISMATCH | 403 | The finalized chain item is not the required payment |
| PROTECTED_RESOURCE_INTEGRITY_FAILED | 503 | The stored resource failed its SHA-256 integrity check |

The API response body carries the stable code. Human-readable messages may become more specific over time.

## Limitations

| Area | Current boundary |
| --- | --- |
| Identity claim | Proves control of an account key and its binding to an agent wallet. It does not prove a real-world identity attribute |
| Sybil resistance | Multiple Concordium accounts may be controlled by the same person. Account control is not a one-person-one-account guarantee |
| Network | The first release targets Concordium testnet and native CCD only |
| Resource scope | One seller resource, up to 256 KiB, with JSON, CSV, or plain-text content |
| Seller operations | The workspace is single-operator and does not yet provide authenticated multi-seller tenancy |
| Mainnet | Not enabled or claimed for this release |

## Route to mainnet

Mainnet is a later release gate, not a configuration switch to flip after a demo.

1. Reproduce the complete testnet flow with a valid badge, genuine owner signature, finalized payment, resource delivery, and independently checkable transaction evidence.
2. Review the signer and sponsor key custody, payment reconciliation, replay protection, resource isolation, audit handling, rate limits, and operational alerts.
3. Add the official mainnet CIS-8004 registry and mainnet network configuration, then verify the x402 facilitator's mainnet support against the live scheme.
4. Run a limited seller pilot with explicit price caps, monitoring, incident procedures, and a rollback path before allowing broader use.

## Security boundaries

- Resource bytes are never released based on frontend state.
- Owner proof is checked server-side against fresh Concordium account credentials.
- The payment sender must match the current registry agentWallet.
- Concordium RPC, registry, or facilitator failure blocks access.
- Payment is not marked complete until finality and the required transfer fields are confirmed.
- Logs and audit records exclude names, identity documents, raw credentials, private keys, and reusable signature material.
- Local fixtures and simulated transactions are test evidence only, never live-chain evidence.

## Evidence and verification

[evidence/README.md](evidence/README.md) records what is verified and what is still missing. Run pnpm run live:check before recording a demo or submitting. It checks the deployed endpoints and writes a timestamped report to evidence/. It is read-only and does not create an owner proof, payment, or resource delivery.

## Development

The frontend is served through Vercel. The main access API and the dedicated facilitator are Cloudflare Workers backed by D1.

Requirements: Node.js 24.13 or later and pnpm 11.

~~~bash
pnpm install
pnpm test
pnpm typecheck
pnpm build
~~~

The facilitator has its own checks:

~~~bash
cd cloudflare/facilitator-worker
npm install
npm run typecheck
npm test
npm run build
~~~

## Documentation

- [Seller quickstart](docs/SELLER_QUICKSTART.md) — protect a seller route with the Pact resource gateway.
- [Judge guide](docs/JUDGE_GUIDE.md) — short pitch, current demo state, and failure cases.
- [Submission checklist](docs/SUBMISSION.md) — programme requirements, evidence checklist, and rollout plan.
- [PC checklist](docs/PC_CHECKLIST.md) — facilitator deployment and testnet setup.
- [Product specification](docs/PACT_ACCESS_SPEC.md) — product boundary and non-goals.
- [Architecture](docs/ARCHITECTURE.md) and [integration decisions](docs/INTEGRATION_DECISIONS.md) — system and trust-boundary detail.
- [Cloudflare backend runbook](docs/CLOUDFLARE_FREE_BACKEND.md) — Worker configuration and deployment.
- [Security policy](SECURITY.md) — vulnerability reporting.
- [Evidence register](evidence/README.md) — verification status and re-check commands.

Historical Somnia/dreamDEX work is retained in Git history and archived under evidence/legacy-somnia/. It is not part of Pact Access and is not submission evidence.
