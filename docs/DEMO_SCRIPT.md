# Pact demo script

## Local walkthrough

1. Build the app and open the workspace. Show the CIS-8004 lookup, then explain that the registry supplies the owner and payout binding.
2. Open **Jobs**. Show the disconnected wallet state and the configuration status. Explain why an unavailable escrow instance disables chain actions.
3. Run the browser smoke against local fixtures and the job and contract suites. Label these local checks when presenting them.

## Live Concordium testnet walkthrough

1. Confirm the escrow module reference, contract address and extracted schema using [the deployment runbook](ESCROW_TESTNET_DEPLOYMENT.md). Use testnet wallets and a real active CIS-8004 registration with a public-safe deliverable.
2. Sign in as the buyer, look up the provider and create a fixed-price job. Sign in as the provider owner in a separate browser profile and authorize the exact agreement in the inbox.
3. Fund from the buyer wallet. Wait for a finalized funding event, then sign and anchor delivery as the provider. Use the buyer to accept and record the finalized payout.
4. Use separate jobs to demonstrate timeout release and undelivered refund. Check the deadlines against chain time.
5. Download the evidence bundle and run `pnpm verify:evidence ./pact-evidence.json`. Compare the contract address with the deployment record and preserve the real finalized transaction references.

If the live environment is unavailable, present the local checks and stop the live walkthrough at the first unavailable step.
