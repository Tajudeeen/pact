# Pact product review

Reviewed on 8 December 2026 against main at `8e90b08` and the live signed-out experience.

## Submission priorities

| Priority | Finding | Change |
| --- | --- | --- |
| Before submission | The public landing page explains four abstract steps. Build evidence links back to wallet-gated Jobs and primarily presents engineering commands. A reviewer cannot follow that path to a completed public example. | Add a single link to one real, completed testnet job. Include readable agreement terms, the deliverable, finalized transaction references, and the evidence JSON. Publish it once independently verified. |
| Before wider testing | The wallet calls in Activity receive a transaction hash before posting it to Pact. A reload or network failure can lose the only client copy before the server accepts it. | Persist the pending reference immediately, scoped to network, account, job, and stage. Retry confirmation with the same hash on reload. Offer a wallet-history recovery path. Test an interrupted handoff with fixtures. |
| High | Agents is a token lookup. It requires a known provider and already carries that provider into job creation. The provider inbox still asks for the agent token. | Call it Verify provider. Save the last verified provider for the signed-in account or offer an explicit saved provider shortcut. Preserve owner checks on the server. |
| High | Providers type a SHA-256 digest by hand. A valid digest can still describe different bytes from the public file. | Offer local file hashing and a copyable result, with the current manual field for automated or prehashed submissions. Keep the public host and the file bytes explicit. |
| Medium | Overview repeats service diagnostics, and Jobs sits beside several explanatory pages. In the live browser, Jobs briefly displayed escrow as unconfigured before the configuration request resolved. | Make Jobs the primary workspace action and put health details under Settings. The cleanup branch distinguishes loading, unavailable, and explicitly unconfigured escrow states. |
| Medium | Activity and the job HTTP router are large, and historical trading docs still sit beside current runbooks. | Extract lifecycle controls by phase only when making related changes. Index historical runbooks separately and preserve current deployment and evidence instructions. |

## First buyer hypothesis

Start with the maintainer of a small open-source developer tool who already commissions a recurring release or documentation check from another team's agent. The first job is a Markdown release-readiness report for a tagged version. Require a feature or compatibility table, links to the source material, and a short list of findings. The next release creates the same job with a new tag and evidence requirements.

Pact is relevant when buyer and provider operate separately and both want a fixed scope, a documented payment rule, and a receipt they can share. A maintainer using their own agent has little reason to open escrow. Validate the hypothesis by asking maintainers about the last review they outsourced and observing one independent buyer request a second job. A demo report alone establishes neither demand nor repeat use.

## Verification boundary

The public browser review covered the landing page and signed-out workspace navigation. The repository review traced the UI through the job API, storage, reconciliation, and evidence interfaces. It did not establish a new signed-in settlement run or mobile rendering result.
