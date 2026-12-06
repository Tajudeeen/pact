# Pact engineering audit

Baseline: main at e0d779810bbdaec8729db30e91934cb3e7c41c5d. See [test results](TEST_REPORT.md) and [release status](RELEASE_STATUS.md).

| Severity | Location | Finding and root cause | Resolution |
| --- | --- | --- | --- |
| High | .github/workflows/deploy-cloudflare.yml, scripts/check-live.mjs | The post-deploy release check requires Somnia trading and market wiring even though Pact's testnet deployment disables trading. It can report failure after publishing a healthy Pact Worker. | Check the Concordium workspace and API contract instead. |
| High | wrangler.jsonc, contracts/pact-escrow | Both checked-in environments leave the escrow address and schema empty. Live transaction and receipt verification requires an independently confirmed testnet instance. | Preserve the configuration gate. Record the module, instance, schema and live transaction evidence before release. |
| Medium | cloudflare/tsconfig.json, worker.ts, access-api.d.ts, .github/workflows/ci.yml | A clean standalone Worker type check failed. It traversed the independent facilitator package, required generated assets before the build, and could not type the account reader and verifier together. Main CI skipped the command. | Limit the project to the main Worker, declare the build-time asset shape, type the adapter boundary and run the check in CI. |
| Medium | src/pages/workspace/Activity.tsx, Evidence.tsx, docs/RELEASE_STATUS.md | The workspace describes delivered capabilities as future work. Refunded jobs have an evidence endpoint but the buyer UI only links evidence when delivery exists. | Align copy with implemented behavior and link verified refund evidence. |
| Medium | server/jobs/http.ts, scripts/verify-pact-evidence.ts | The evidence endpoint is public and includes the signed receipt and its delivery URL. Publishing a production job with a private link can expose the link. | Make the publication boundary explicit before signing. Review product access policy before a broader release. |

The main Worker serves the bundled React SPA and forwards API routes to PactLane. Its SQLite-backed record store holds sessions, challenges, agreements and verified transaction projections. Concordium registry and credential adapters supply agent identity and signature checks. The Rust contract controls funds. Wallet Proxy reads are used to validate finalized transaction effects and escrow events. Pending submissions can be revisited by Durable Object alarms. The evidence bundle is an export from the projection and can be checked independently using the CLI.

The repository still serves legacy Somnia routes and a markets Durable Object, and CI covers their behavior. Pact Access also shares the Concordium signature adapter used by jobs. The facilitator has its own manifest and Wrangler configuration. These are active or separately packaged dependencies, so removal requires a compatibility and deployment migration.

The official [CIS-8004 standard](https://docs.concordium.com/en/mainnet/technical-reference/agent-registry/cis-8004.html) documents that ownership can transfer and the payout metadata is cleared on transfer. Pact checks the owner and registered payout account again at funding preparation. A registry or funding authorization check by itself establishes neither a finalized transfer nor the state of escrow.

Additional findings from implementation:

| Severity | Location | Finding and disposition |
| --- | --- | --- |
| High | scripts/verify-pact-evidence.ts | The CLI checks the receipt signature against credentials supplied inside the bundle and checks events at the bundle's claimed contract. Live release still needs independently trusted deployment and historical signer credential provenance. |
| Medium | server/jobs/http.ts, Activity.tsx | Retried job submissions previously created independent agreements. The API now binds a request key to one buyer and immutable input, and the workspace reuses the key and deadlines on retry. |
| Medium | server/jobs/http.ts | The escrow config endpoint previously contacted Wallet Proxy without a contract address or schema. It now returns the disabled state without that dependency. |
| Medium | src/layouts/WorkspaceLayout.tsx, src/workspace.css | The closed mobile menu sat offscreen and could retain keyboard-focusable links. It is now hidden and closing it restores focus. |
| Medium | src/pages/Landing.tsx | The landing page used a timed full-screen intro while content was already available. Browser inspection confirmed it blocked the first view of the app. The intro was removed. |

## Cloudflare release verification, 6 December 2026

[Actions run 47709983763](https://github.com/Tajudeeen/pact/actions/runs/47709983763) succeeded and published Worker version `19a21be8-ca5f-4bed-a856-e553103d328f` from main commit `db9bc363358f09f005461d615e0368926cb8c132`. The checked live Worker served the homepage and health, signed-out session, and escrow configuration endpoints with HTTP 200. The unauthenticated jobs endpoint returned HTTP 401 with `SIGN_IN_REQUIRED`. Escrow reported `configured: false`, with null contract and genesis hash.

The public Agent Card route returned HTTP 404 with plain text. The deployed tree lacks the card. Engineering commit `17c649a` adds the card, Git byte-preservation rule, asset generator change, release smoke script, and workflow wiring. The engineering branch's card hashes to `b352ca2cc404aa912398c35d702dac170e9897faf8e99a7bb18e475f378e7e63`. Public verification requires a release containing those changes and a fresh HTTP and hash check.

On the engineering tree, 64 targeted fixture tests across 11 files passed. They covered registry verification and bindings, wallet and job authorization, job state and persistence, funding confirmation, finalized delivery and settlement evidence, and reconciliation. The full suite also passed with 330 tests across 46 files. This verification submitted no blockchain transactions and used no funds.
