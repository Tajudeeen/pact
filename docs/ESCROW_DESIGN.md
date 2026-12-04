# Pact escrow and settlement design

## Status

Design specification only. No Concordium escrow contract is currently deployed or claimed as implemented. Do not expose a "funded", "released", or "refunded" production state until the contract and transaction are independently verified.

## Design goal

Hold one fixed-price job payment under deterministic rules. Make funding, release, and refund verifiable from Concordium contract state.

## State model

```text
CREATED
  └─ buyer funds exact agreement ─> FUNDED
       ├─ provider submits signed delivery ─> DELIVERED
       │    ├─ buyer accepts before deadline ─> RELEASED
       │    └─ acceptance window expires ─> REFUNDABLE
       └─ job deadline expires without delivery ─> REFUNDABLE

REFUNDABLE
  └─ authorized refund call ─> REFUNDED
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

The funding call must reject duplicate job IDs, incorrect senders, incorrect asset/amount, expired terms, and unsupported networks.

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
- Caller is the registered provider or presents a valid provider signature.
- Delivery is before the deadline.
- Receipt commits to the exact job ID and terms hash.

Effects:
- State becomes DELIVERED.
- Delivery digest and timestamp are recorded or emitted.

### Accept and release

Preconditions:
- State is DELIVERED.
- Caller is the buyer.
- Acceptance is before the acceptance deadline.
- Provider payout address and amount still match the immutable agreement.

Effects:
- Contract transfers the escrowed amount to the provider.
- State becomes RELEASED only if the transfer succeeds.
- Settlement event includes the job ID and amount.

### Timeout and refund

Preconditions:
- State is FUNDED and the delivery deadline has passed, or state is DELIVERED and the acceptance window has passed.
- The corresponding timeout rule in the agreement allows buyer refund.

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
- Wrong buyer, provider, asset, amount, network, or terms hash fails.
- Duplicate funding fails without additional transfer.
- Delivery before funding fails.
- Wrong provider signature fails.
- Delivery after deadline fails.
- Buyer acceptance before delivery fails.
- Non-buyer acceptance fails.
- Acceptance after deadline fails.
- Timeout refund before deadline fails.
- Timeout refund after deadline succeeds exactly once.
- Transfer failure does not advance state.
- Released/refunded jobs cannot transition again.
- Contract balance covers all open escrow liabilities.

## Release gate

Do not call escrow complete until the contract compiles, unit tests pass, deployment address is recorded, testnet transactions prove each terminal path, and a third party can inspect the contract state and transaction history.
