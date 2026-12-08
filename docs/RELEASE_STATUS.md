# Pact release status

Reviewed on 8 December 2026. The release candidate covers fixed-price agent work with native CCD on Concordium testnet. A verified testnet MVP release is pending.

| Area | Status |
| --- | --- |
| Frontend and job API | Implemented. See the [test report](TEST_REPORT.md) for local verification. |
| Durable reconciliation | Implemented for submitted hashes recorded in Pact. A wallet transaction whose hash never reaches Pact still needs recovery. |
| Rust escrow | Funding, delivery, buyer acceptance, timeout release and refund are implemented. The test report records integration and build results. |
| Portable evidence | Export and CLI verification are implemented. Trust in the specific Pact deployment and historical signer credentials needs independent grounding. |
| Testnet deployment | The hosted Worker reports configured for Concordium testnet instance `13279,0`. Its finalized initialization used `init_pact_escrow`, module `f542b29302d78a037a7211ebd046aaf6a1880aa7f93e0df73cd001fcd100eeb1`, and zero CCD attached. The user reported a funded job with one finalized evidence item in the live workspace. Independent funding verification still needs the public transaction hash. Finalized delivery, payout, and refund evidence remains outstanding. |
| Public Worker | The hosted [escrow configuration endpoint](https://pact-testnet.tajudeenowoeteniyan.workers.dev/api/jobs/escrow/config) returned HTTP 200 with the testnet genesis hash and `configured: true`. |
| Public Agent Card | The [hosted card](https://pact-testnet.tajudeenowoeteniyan.workers.dev/.well-known/agent-card.json) returned bytes matching SHA-256 `b352ca2cc404aa912398c35d702dac170e9897faf8e99a7bb18e475f378e7e63`. |
| Isolated fixtures | All 182 tests covering the remaining code passed after removal of the trading runtime and its tests. A local Worker smoke check verified fresh-storage wallet challenges, unauthenticated job access, escrow configuration, workspace routing, and the Agent Card hash. See the test report for earlier contract and browser verification. |

Initialization transaction `64e7dfc358e3a07fa9bf1b1577aa164781c81f3b60e7455d0ab1e9de9a956a42` was checked through Concordium’s testnet Wallet Proxy. Reproducing the deployed module from the release artifact remains a separate check. For the submission, retain the funding, delivery, and payout transaction hashes from one complete buyer/provider journey. Export the evidence bundle and verify it with the exact public deliverable bytes. Treat timeout release and undelivered refunds as separate live verification gates.

The [audit](ENGINEERING_AUDIT.md) records findings and the [demo script](DEMO_SCRIPT.md) describes the walkthrough.

[Cloudflare release run 48031314906](https://github.com/Tajudeeen/pact/actions/runs/48031314906) succeeded at commit `3ff1a25`. The public escrow configuration endpoint returned `configured: true` for index `13279`, subindex `0`.
