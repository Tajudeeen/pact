# Pact escrow and settlement design

## Status

The first native-CCD Rust contract is implemented at `contracts/pact-escrow`. The dedicated GitHub Actions workflow has passed Concordium entrypoint integration tests and produced the schema-embedded Wasm artifact for the PR #22 source commit merged into `main`.

This is source and local-execution verification only. The contract has not yet been deployed to Concordium testnet, and live browser-to-chain funding or settlement has not been demonstrated. Do not expose a funded, released, or refunded production state until a deployed contract and finalized transaction are independently verified.

CI evidence:
- https://github.com/Tajudeeen/pact/actions/runs/47311925198
- https://github.com/Tajudeeen/pact/pull/22

## Design goal

Hold one fixed-price job payment under deterministic rules. Make funding, release, and refund verifiable from Concordium contract state and finalized transactions.

## State model

```text
CREATED
  └─ buyer funds exact agreement ─> FUNDED
       ├─ provider submits delivery digest ─> DELIVERED
       │    ├─ buyer accepts before deadline ─> RELEASED
       │    └─ acceptance window expires ─> RELEASED
       └─ job deadline expires without delivery ─> REFUNDED
```

A disputed state is intentionally excluded from the first contract unless a real, bounded resolution mechanism is implemented. A state that can freeze funds indefinitely is not acceptable.

## Agreement binding

The backend and transaction builder must bind:
- Job ID.
- Buyer account.
- Provider payout account.
- Provider owner account, freshly verified against CIS-8004 before funding.
- Provider agent identifier commitment.
- Canonical terms hash.
- Exact native CCD amount in microCCD.
- Funding deadline.
- Delivery deadline.
- Acceptance window.
- Concordium testnet and deployed contract address.
- Protocol version.

The funding call must reject duplicate job IDs, incorrect senders, incorrect native-CCD amount, expired terms, and unsupported networks. The contract stores the terms commitment but does not independently recompute the backend's canonical SHA-256 agreement encoding. The backend must re-resolve the active CIS-8004 registration immediately before funding and compare its owner and payout wallet with the immutable agreement and the provider's job-bound owner authorization.

## Transitions

### Fund

Preconditions:
- Job does not exist.
- Current time is before the funding cutoff.
- Sender is the buyer named in the agreement.
- Attached CCD amount exactly matches the committed microCCD amount.
- Terms and provider commitments are non-zero.
- Backend has revalidated the current provider registration, owner authorization, and payout wallet.

Effects:
- Funds are held by the contract.
- State becomes FUNDED.
- A funding event is emitted with the job ID, terms hash, provider-agent hash, buyer, provider payout account, provider owner account, and exact amount.

### Deliver

Preconditions:
- State is FUNDED.
- Caller is either the fixed provider payout account or the job-bound provider owner account recorded at funding. The backend must have verified the owner binding against the current CIS-8004 record before funding.
- Delivery is before the deadline.
- Output digest is non-zero and bound to the provider-signed delivery receipt off-chain.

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
- The provider owner account is an off-chain registry binding checked by Pact before funding. The contract stores the account for delivery authorization but does not independently prove CIS-8004 ownership.
- Contract upgradeability, if any, must be explicit and constrained. Prefer immutable first release.

## Integration boundary

x402 is a payment request and payment proof/settlement protocol. It does not by itself provide conditional escrow. If an x402 scheme settles directly to a seller account, it cannot be described as escrow.

## Test matrix

The current integration suite covers:
- Exact valid funding and contract balance increase.
- Wrong attached amount and duplicate funding rejection.
- Provider-only delivery and zero digest rejection.
- Buyer acceptance and exact provider payout.
- Acceptance-timeout release blocked before expiry and available after expiry.
- Buyer-only undelivered refund after the delivery deadline.
- Repeat settlement rejection after release.

Additional release checks still required:
- Explicit wrong buyer and wrong provider cases for every applicable entrypoint.
- Acceptance exactly at and immediately after the deadline.
- Transfer-failure rollback behavior.
- Contract liability accounting across multiple simultaneously funded jobs.
- Independent verification of emitted event payloads and view-state transitions.

## Release gate

Do not call escrow complete until the contract compiles, integration tests pass, deployment address is recorded, testnet transactions prove each terminal path, and a third party can inspect the contract state and transaction history.
