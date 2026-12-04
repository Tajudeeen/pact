# Pact escrow testnet deployment

This runbook deploys the reviewed Pact escrow module to Concordium testnet. It does not deploy automatically. A human must review the artifact, choose the funded testnet account, and approve the deployment and initialization transactions in their wallet.

## Preconditions

- The `escrow-contract` workflow passes on the exact commit being deployed.
- The `Pact quality` workflow passes on the same commit.
- The contract module artifact is downloaded from that successful GitHub Actions run, not rebuilt from an unreviewed local checkout.
- Concordium Wallet for Web is set to testnet and the deploying account has enough testnet CCD for module storage, initialization, and later test transactions.
- The module artifact is `pact_escrow.wasm.v1` and includes the contract schema.
- The deploying account is a dedicated testnet account. Never paste a seed phrase, private key, or exported wallet key into chat, source code, CI variables, or this repository.

## 1. Download and verify the artifact

Open the successful `escrow-contract` run for the commit being released. Download the `pact-escrow-wasm` artifact and extract it.

Confirm the filename is:

```text
pact_escrow.wasm.v1
```

Keep the Actions run URL, source commit SHA, and downloaded artifact together in the deployment record. Do not rename or replace the artifact after recording its source.

## 2. Deploy the module

Install and configure `concordium-client` for testnet using the official Concordium developer setup guide. Then run:

```powershell
concordium-client module deploy .\pact_escrow.wasm.v1 --sender <TESTNET_ACCOUNT_NAME> --name pact-escrow-v1 --grpc-ip grpc.testnet.concordium.com --grpc-port 20000 --secure
```

Review the transaction fee and approve the transaction with the testnet wallet configured in `concordium-client`.

Record the returned module reference. Module deployment only publishes the code. It does not create a contract instance or escrow state.

## 3. Initialize the contract instance

The contract initializer takes no parameters and must not receive CCD. Run:

```powershell
concordium-client contract init <MODULE_REFERENCE> --sender <TESTNET_ACCOUNT_NAME> --contract pact_escrow --energy 30000 --name pact-escrow-testnet --grpc-ip grpc.testnet.concordium.com --grpc-port 20000 --secure
```

Record the returned contract address as `index,subindex`. Initialization creates a new empty escrow instance. It does not fund a job.

## 4. Verify the deployment

Before wiring the address into the application:

- Confirm the module reference and contract address on Concordium testnet explorer.
- Confirm the deployed contract name is `pact_escrow`.
- Confirm the module version is V1 and the deployed module matches the artifact from the recorded Actions run.
- Read the contract's `view` entrypoint for a non-existent job and confirm it returns no job.
- Record the network, source commit SHA, Actions run URL, artifact checksum, module reference, contract address, deployer account, and deployment transaction references.

Do not add the contract address to production configuration until these checks are complete.

## 5. Configure the deployed contract and browser-wallet schema

The `pact-escrow-wasm` CI artifact contains both:
- `pact_escrow.wasm.v1`, the reviewed deployable module.
- `pact_escrow.schema.base64`, the exact module schema used by the Concordium browser wallet.

The schema must come from the same Wasm artifact that was deployed. Do not use a schema copied from another commit.

From the repository root, the schema can also be extracted with:

```powershell
node .\scripts\extract-concordium-schema.mjs .\pact_escrow.wasm.v1
```

Configure these non-secret Worker variables for the deployed environment:

- `PACT_ESCROW_CONTRACT_INDEX`: the contract instance index returned by initialization.
- `PACT_ESCROW_CONTRACT_SUBINDEX`: the contract instance subindex, normally `0`.
- `PACT_ESCROW_SCHEMA_BASE64`: the complete contents of `pact_escrow.schema.base64`.
- `PACT_CONCORDIUM_WALLET_PROXY_URL`: keep this on `https://wallet-proxy.testnet.concordium.com` for v1.

Redeploy the Worker after setting the values. The application checks the browser wallet's selected genesis hash against the configured testnet proxy before enabling contract calls. Before funding, the API rechecks the active CIS-8004 owner and payout wallet, then verifies the finalized transaction, exact `Funded` event, and finalized block time. Delivery requires a provider-owner-signed receipt and a matching finalized `Delivered` event. Acceptance, timeout release, and undelivered refund each require the exact finalized contract event and finalized block time before the job projection changes.

Do not enable funding if the module reference, contract address, schema artifact, and source commit do not all match.

## 6. Funding is a separate release gate

The first real job funding transaction must be built from the canonical job agreement and the deployed contract schema. The transaction must:

- Call `pact_escrow.fund`.
- Use the exact 32-byte job ID, terms hash, and provider-agent commitment.
- Use the provider payout account and current provider owner account resolved from the trusted CIS-8004 registry record. The backend must verify the owner's job-bound signature before returning the funding parameters.
- Set the committed amount in microCCD and attach exactly the same native CCD amount.
- Use funding and delivery deadlines in milliseconds and an acceptance window between 60 seconds and 7 days.
- Be signed by the buyer account that owns the agreement.

Do not fund a job until the buyer UI displays the exact CCD amount and provider payout account, the browser wallet is on Concordium testnet, the backend has revalidated the provider owner and payout wallet, and the resulting finalized transaction is checked against the deployed contract and `Funded` event. After delivery, the provider owner signs the deliverable URL and SHA-256 digest. The backend verifies that signature, the contract delivery event, and the finalized block time before marking the job delivered.

## Current release boundary

This runbook covers module deployment, empty-instance initialization, and configuration of the full v1 contract lifecycle. Source code now implements buyer funding, provider-owner-signed delivery receipts, provider delivery, buyer acceptance, acceptance-timeout release, undelivered refund, finalized-event reconciliation, public evidence lookup, and an independent evidence-verification CLI. No live escrow capability is claimed until the deployed address and matching schema are configured and real testnet transactions prove every path. Durable Object alarm reconciliation is implemented for delayed or missed transaction notifications, but it still needs a live testnet run to prove recovery against real pending and finalized transactions. A successful deployment alone is not evidence that those flows work.

## Official references

- [Concordium module deployment](https://docs.concordium.com/en/mainnet/docs/smart-contracts/guides/deploy-module.html)
- [Concordium contract initialization](https://docs.concordium.com/en/mainnet/how-to/smart-contracts/initialize-contract.html)
- [Concordium smart contract lifecycle](https://docs.concordium.com/en/mainnet/learn/smart-contracts/contract-lifecycle.html)
