# Pact Escrow contract

Concordium Rust smart contract for fixed-price agent-work escrow.

## Current scope

- Buyer funds a job with native CCD. The buyer is taken from the transaction sender.
- The contract stores the provider payout account, agent commitment, terms hash, exact CCD amount, and deadlines. The attached native CCD amount must equal the committed `amount_micro_ccd` field.
- The provider payout account commits a delivery digest before the delivery deadline.
- Buyer acceptance releases funds atomically.
- If the buyer does not act before the acceptance window expires, anyone can trigger release to the fixed provider account.
- If the provider never delivers, only the buyer can reclaim funds after the delivery deadline.
- Terminal jobs cannot be funded or settled again.

The contract does not verify CIS-8004 registration or Concordium owner proof. Those checks must happen in the Pact backend before the buyer funds the exact terms commitment. The contract records the agent and terms commitments for later evidence correlation.

## Build

Requires Rust, the `wasm32v1-none` target, and `cargo-concordium` 5.x.

```sh
rustup target add wasm32v1-none
cargo install --locked cargo-concordium
cargo concordium build --out ./concordium-out/pact_escrow.wasm.v1
```

The repository CI runs the native Rust test suite and builds the Concordium Wasm module on every push and pull request. These checks validate compilation and the current helper tests only. They are not contract-entrypoint integration tests, and no deployment address or live escrow settlement has been verified. Do not deploy this first-pass implementation before entrypoint-level authorization, transfer, rollback, and replay tests pass.
