# Engineering progress

| Work | Files | Verification |
| --- | --- | --- |
| Reproduced and repaired Cloudflare type checking | Worker types, job auth adapter, CI workflows | Clean-project Cloudflare check, auth tests and bundle passed |
| Made buyer retries idempotent and corrected release smoke | Job routes, workspace job form, release smoke | Concurrent request regression and four local Worker HTTP checks passed |
| Covered exact escrow deadlines | Rust integration tests and dependency lockfile | Local Wasm unit and integration suites and schema build passed |
| Improved landing, workspace navigation and evidence links | React pages, CSS and browser smoke | Full unit suite and three Chromium viewports passed |
| Updated release and demonstration material | README and docs | Claims checked against the repository and actual local results |

Remaining work is tracked in [release status](RELEASE_STATUS.md). The next verification target is the full wallet-to-chain test against a trusted Concordium testnet escrow instance and an active provider registration.
