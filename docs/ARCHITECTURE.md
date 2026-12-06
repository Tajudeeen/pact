# Pact architecture

Pact coordinates one fixed-price job between a buyer and a registered provider on Concordium testnet. The escrow contract holds native CCD and determines payout or refund.

| Component | Responsibility |
| --- | --- |
| React workspace | Agent lookup, wallet sign-in, buyer agreements, provider inbox, transaction submission and evidence links |
| Hono job routes | Request validation, session checks, provider authorization, transaction preparation and confirmation |
| PactLane Durable Object | SQLite records, serialized requests, pending-transaction reconciliation and alarms |
| CIS-8004 and account credentials | Active registration, owner account, registered payment wallet and account key verification |
| Rust escrow | Fixed price, buyer and provider identities, delivery digest, deadlines, settlement and contract events |
| Evidence CLI | Re-fetches chain references and checks matching escrow events and receipt contents |

The buyer creates an agreement after Pact resolves the current active provider. The provider owner authorizes its immutable terms with a one-time signature. Funding preparation rechecks the registry owner and payout wallet. The browser checks the selected wallet network and submits the transaction. The API checks the finalized sender, contract, action, amount and matching event before projecting a new job state. After Pact has stored a submitted hash, the Worker alarm can also complete this verification without the browser.

The contract supports funded, delivered, released and refunded states. A provider owner or payout account can deliver on time. The buyer can accept up to the acceptance deadline, and anyone can trigger payout after it. An undelivered job can be refunded to the buyer after the delivery deadline. See [escrow design](ESCROW_DESIGN.md) for the contract data and event layout.

Evidence exports are public when a delivery or refund has finalized. The signed URL is included in delivery evidence. A verifier needs an independently known Pact instance and historical account-credential provenance to make the strongest identity and deployment claims.

The Worker also preserves the previous Somnia and Pact Access integrations for compatibility. The main job flow reuses the account signature adapter. The separately packaged x402 facilitator serves the older resource-payment flow.
