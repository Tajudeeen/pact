# Pact escrow and settlement design

## Status

A first-pass Rust contract exists at `contracts/pact-escrow`, but it has not yet passed a Wasm build, integration tests, or testnet deployment. No production escrow capability is claimed. Do not expose a "funded", "released", or "refunded" production state until the deployed contract and transaction are independently verified.

## Design goal

Hold one fixed-price job payment under deterministic rules. Make funding, release, and refund verifiable from Concordium contract state.

## State model

```text
CREATED
  └─ buyer funds exact agreement ─> FUNDED
       ├─ provider submits signed delivery ─> DELIVERED
       │    ├─ buyer accepts before deadline ─> RELEASED
       │    └─ acceptance window expires ─> RELEASED
       └─ job deadline expires without delivery ─> REFUNDED
```

A disputed state is intentionally excluded from the first contract unless a real, bounded resolution mechanism is implemented. A state that can freeze funds indefinitely is not acceptable.

## Agreement binding

The contract must store or verify a commitment to:
- job ID;
- buyer account;
- provider payout account;
- provider agent identifier;
- terms hash;
- exact asset and amount;
- delivery deadline;
- acceptance deadline;
- protocol version.

The funding call must reject duplicate job IDs, incorrect senders, incorrect native-CCD amount, expired terms, and unsupported networks. The first release accepts native CCD only. The backend must verify that the terms hash commits to the same buyer, provider, amount, deadlines, and agent registration supplied to the contract. The contract stores that commitment but does not independently recompute the backend's SHA-256 JSON encoding.

## Transitions

### Fund

Preconditions:
- Job does not exist.
- Current time is before the funding cutoff.
- Sender is the buyer named in the agreement.
- Attached amount and asset exactly match the agreement.
- Terms commitment is valid.

Effects:
- Funds are held by the contract.
- State becomes FUNDED.
- A funding event is emitted.

### Deliver

Preconditions:
- State is FUNDED.
- Caller is the fixed provider payout account recorded at funding.
- Delivery is before the deadline.
- Receipt commits to the exact job ID and terms hash.

Effects:
- State becomes DELIVERED.
- Delivery digest and timestamp are recorded or emitted.

### Accept and release

Preconditions:
- State is DELIVERED.
- Caller is the buyer.
- Acceptance is at or before the acceptance deadline.
- Provider payout address and amount still match the immutable agreement.

Effects:
- Contract transfers the escrowed amount to the provider.
- State becomes RELEASED only if the transfer succeeds.
- Settlement event includes the job ID and amount.

### Acceptance timeout release

Preconditions:
- State is DELIVERED.
- The acceptance window has passed.

Effects:
- Any account may trigger release.
- Contract transfers the escrowed amount to the fixed provider payout account.
- State becomes RELEASED only if the transfer succeeds.
- The buyer cannot reclaim funds solely by remaining silent.

### Undelivered job refund

Preconditions:
- State is FUNDED.
- The delivery deadline has passed without a delivery.
- Caller is the buyer.

Effects:
- Contract transfers the escrowed amount back to the buyer.
- State becomes REFUNDED only if the transfer succeeds.
- Refund event includes the job ID and amount.

## Required security properties

- State transitions are one-way and terminal states cannot be reopened.
- Contract-held balance must cover all outstanding job liabilities.
- No arbitrary recipient or amount can be supplied at release/refund time.
- All arithmetic is checked.
- Reentrancy and callback behavior are addressed according to Concordium's contract model.
- Transaction failure leaves the job in its prior state.
- Duplicate calls cannot transfer funds twice.
- Events expose enough data to index jobs without disclosing private credentials.
- No admin backdoor can withdraw active escrow funds.
- Contract upgradeability, if any, must be explicit and constrained. Prefer immutable first release.

## Integration boundary

x402 is a payment request and payment proof/settlement protocol. It does not by itself provide conditional escrow. The chosen Concordium x402 Exact scheme must be checked against the actual escrow funding method before integration. If x402 settles directly to a seller account, it cannot be described as escrow.

## Test matrix

- Exact valid funding succeeds.
- Wrong buyer or provider caller fails.
- Attached CCD amount that differs from the committed microCCD amount fails.
- Non-native-CCD funding is impossible because the first release accepts only native CCD.
- Duplicate funding fails without additional transfer.
- Delivery before funding fails.
- A caller other than the fixed provider payout account cannot deliver.
- Delivery after deadline fails.
- Buyer acceptance before delivery fails.
- Non-buyer acceptance fails.
- Acceptance after deadline fails.
- Acceptance-timeout release before deadline fails.
- Acceptance-timeout release after deadline pays the fixed provider exactly once.
- Undelivered-job refund before deadline fails.
- Undelivered-job refund after deadline returns funds to the buyer exactly once.
- Transfer failure does not advance state.
- Released/refunded jobs cannot transition again.
- Contract balance covers all open escrow liabilities.

## Release gate

Do not call escrow complete until the contract compiles, unit tests pass, deployment address is recorded, testnet transactions prove each terminal path, and a third party can inspect the contract state and transaction history.


## Implementation checkpoint

A first Rust contract crate now exists at `contracts/pact-escrow`. It accepts native CCD funding, stores each job in a state map, authorizes delivery from the fixed provider account, releases funds on buyer acceptance or acceptance timeout, and refunds undelivered jobs to the buyer after the delivery deadline. It emits off-chain events and exposes a read-only job view.

The module has not yet passed a Rust/Wasm build or Concordium integration tests. A dedicated GitHub Actions workflow now builds the Wasm module. Do not deploy or call this production-ready until that workflow passes and the contract has integration tests covering authorization, duplicate funding, exact transfer amounts, timeout boundaries, failed transfers, and terminal-state replay.
