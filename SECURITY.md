# Security and trust boundaries

## Pact jobs and escrow

Pact uses the configured CIS-8004 registry to resolve provider ownership and payout accounts. The backend verifies account signatures and binds provider authorization to the specific job and immutable terms. The escrow contract enforces amounts, deadlines, state transitions and the committed payout recipient. Registry ownership and provider signature verification are backend responsibilities.

The provider-signed delivery receipt commits to the output digest. Buyers review content against the agreement. Pact v1 has no dispute process, and after finalized delivery anyone can trigger payout when the acceptance window expires.

Pact checks finalized contract events before advancing its job records. The evidence verifier can recheck chain references and the included signature, with historical credential provenance requiring independent verification. Use fixture data or faucet CCD for testnet demonstrations.
