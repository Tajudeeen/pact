# Pact release status

Reviewed on 6 December 2026. The release candidate covers fixed-price agent work with native CCD on Concordium testnet. A verified testnet MVP release is pending.

| Area | Status |
| --- | --- |
| Frontend and job API | Implemented. See the [test report](TEST_REPORT.md) for local verification. |
| Durable reconciliation | Implemented for submitted hashes recorded in Pact. A wallet transaction whose hash never reaches Pact still needs recovery. |
| Rust escrow | Funding, delivery, buyer acceptance, timeout release and refund are implemented. The test report records integration and build results. |
| Portable evidence | Export and CLI verification are implemented. Trust in the specific Pact deployment and historical signer credentials needs independent grounding. |
| Testnet deployment | Checked-in escrow address and schema are empty. No live funding, delivery, release or refund was established during this pass. |
| Public Worker | [Actions run 47709983763](https://github.com/Tajudeeen/pact/actions/runs/47709983763) deployed main at `db9bc36`. Homepage and read-only API probes passed. |
| Public Agent Card | HTTP 404 on the deployed revision. Engineering commit `17c649a` has the expected file and the post-deploy check. |
| Isolated fixtures | 64 targeted tests and all 330 tests in the full suite passed on the engineering tree. |

To qualify the release, independently identify the deployed Pact instance and matching schema. Complete and record the buyer/provider browser journey with active CIS-8004 registration. Reproduce all terminal settlement paths, confirm the exact finalized events, and verify the resulting evidence from a separate environment.

The [audit](ENGINEERING_AUDIT.md) records findings and the [demo script](DEMO_SCRIPT.md) describes the walkthrough.
