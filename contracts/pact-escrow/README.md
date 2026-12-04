# Pact Escrow contract

Concordium Rust smart contract for fixed-price agent-work escrow.

## Current scope

- Buyer funds a job with native CCD. The buyer is taken from the transaction sender. The `Funded` event commits to the job ID, terms hash, provider-agent hash, buyer, payout account, provider owner, and amount.
- The contract stores the provider payout account, provider owner account, agent commitment, terms hash, exact CCD amount, and deadlines. The attached native CCD amount must equal the committed `amount_micro_ccd` field.
- The provider payout account or the job-bound provider owner account commits a delivery digest before the delivery deadline. Pact verifies the owner against the live CIS-8004 registry before funding. The contract stores that owner binding but does not independently verify registry state or the owner's signature.
- Buyer acceptance releases funds atomically.
- If the buyer does not act before the acceptance window expires, anyone can trigger release to the fixed provider account.
- If the provider never delivers, only the buyer can reclaim funds after the delivery deadline.
- Terminal jobs cannot be funded or settled again.
- A read-only `view` entrypoint exposes the stored job record.

The contract does not verify CIS-8004 registration or Concordium owner proof. Those checks must happen in the Pact backend before the buyer funds the exact terms commitment. The funded agreement stores the provider owner account so the verified owner can submit delivery even when the registered agent payout wallet is separate. The provider's on-chain delivery call currently records a digest. Pact must separately verify and retain the provider-signed receipt before treating the delivery as attributable evidence.

## Verification

The dedicated `escrow-contract` GitHub Actions workflow runs:
1. Concordium smart-contract entrypoint integration tests using the local execution engine.
2. A schema-embedded Wasm build.
3. Artifact upload as `pact-escrow-wasm`.

The workflow passed for PR #22 source commit `bda403569e3a43caed053031ffeb405ebdd79559`, merged into `main`:
https://github.com/Tajudeeen/pact/actions/runs/47311925198

This verifies the source and local contract execution paths covered by the tests. It does not prove testnet deployment, wallet integration, or live settlement.

## Build

Requires Rust, the `wasm32v1-none` target, and `cargo-concordium` 5.x.

```sh
rustup target add wasm32v1-none
cargo install --locked cargo-concordium
cargo concordium test --out ./concordium-out/pact_escrow.wasm.v1
cargo concordium build --out ./concordium-out/pact_escrow.wasm.v1
```

## Deployment

Follow [the testnet deployment runbook](../../docs/ESCROW_TESTNET_DEPLOYMENT.md). A human must review the exact successful CI artifact, select a dedicated testnet account, and approve module deployment and contract initialization. Never put a seed phrase, private key, or exported wallet key in chat, source code, CI variables, or this repository.

A deployed module reference and contract address must be recorded with the source commit, Actions run, artifact checksum, deployer account, and transaction references before the application can enable funding.
