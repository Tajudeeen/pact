# Pact engineering test report

Run on 6 December 2026 with Node.js 24.22.3, pnpm 11.25.0, Rust 1.100.1 and cargo-concordium 5.0.0.

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | Passed |
| `pnpm typecheck` | Passed |
| `pnpm test` | 330 passed across 46 files |
| `pnpm build` | Passed |
| `pnpm check:cloudflare` | Passed, including before asset generation |
| `pnpm build:cloudflare` | Passed, Wrangler dry run |
| Local Worker read-only smoke | Four checks passed. Durable storage ready, signed-out session empty, private job list returned 401, and unconfigured escrow was reported disabled. |
| `cargo concordium test` | Wasm unit tests and six escrow integration cases passed |
| `cargo concordium build` and schema extraction | Passed. Produced a local schema-embedded Wasm artifact. This was the standard development build. |
| Chromium browser smoke | Passed at 1440×900, 768×1024 and 390×844 using isolated API fixtures |

The main baseline's standalone Cloudflare type check failed for project scope, generated assets, and account adapter typing. The branch also caught an outdated landing headline assertion after the copy changed. The full suite was rerun after updating that assertion.

Browser coverage included the public workspace entry, responsive navigation, keyboard focus return, a missing wallet, browser refresh, registry outage and retry, and navigation to the evidence page. The smoke saves screenshots in `test-results/browser-smoke/`.

To reproduce browser checks, build the app, start `pnpm exec vite preview --host 127.0.0.1`, and run `pnpm exec playwright-core install chromium --only-shell` followed by `node scripts/browser-smoke.mjs`. Set `PACT_CHROMIUM_PATH` to use another Chromium executable. This run used a standalone Chromium executable after the default browser download failed. Local Wrangler needed an environment-specific network interface workaround to launch in the execution sandbox.

Job suites exercise synthetic accounts, chain responses and failure paths, including concurrent duplicate creation, altered retry inputs, auth expiry and replay, job scoping and finalized event matching. Contract tests exercise exact amount and authorization checks, mutually exclusive deadline paths, duplicate calls and terminal states. These checks establish local behavior.

The authenticated lifecycle was verified through component, API and contract tests. The browser smoke covers the journeys listed above. A live wallet-to-chain test, trusted testnet instance, historical signer credentials and published chain evidence remain release requirements.
