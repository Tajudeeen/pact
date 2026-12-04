import { useEffect, useState } from "react";
import { Coins, RefreshCw, ShieldAlert } from "lucide-react";
import { accessApi } from "../../access/api";

type ContractHealth = Record<string, unknown>;

export function Payments() {
  const [health, setHealth] = useState<ContractHealth | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    accessApi<ContractHealth>("/health", { signal: controller.signal })
      .then(setHealth)
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message || "API health check failed.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [revision]);

  return (
    <div className="workspace-page">
      <div className="workspace-page-heading">
        <div>
          <div className="workspace-eyebrow">CONCORDIUM · NATIVE CCD</div>
          <h1>Escrow</h1>
          <p>Inspect the conditional settlement design and the API's availability. A healthy API does not prove that an escrow contract is deployed or funded.</p>
        </div>
        <span className="workspace-readonly-pill">NO LIVE ESCROW CLAIM</span>
      </div>
      <section className="workspace-panel">
        <div className="workspace-panel-heading">
          <span className="workspace-panel-icon"><Coins size={19}/></span>
          <div><h2>Settlement implementation</h2><p>The first release uses native CCD held by a Concordium contract.</p></div>
        </div>
        {loading && <p className="workspace-muted">Checking Pact API…</p>}
        {error && <div className="workspace-inline-error" role="alert">{error}<button onClick={() => setRevision((value) => value + 1)}><RefreshCw size={13}/> Retry</button></div>}
        {!loading && !error && health && (
          <>
            <div className="workspace-payment-state is-disabled"><i/> API reachable, escrow deployment unverified</div>
            <pre className="workspace-health-json">{JSON.stringify(health, null, 2)}</pre>
          </>
        )}
        <div className="workspace-evidence-table">
          <div><span>Funding</span><p>Buyer deposits the exact agreed CCD amount into the deployed contract before work starts.</p></div>
          <div><span>Buyer acceptance</span><p>Buyer acceptance within the window releases funds to the fixed provider payout wallet.</p></div>
          <div><span>Acceptance timeout</span><p>Anyone may trigger provider payout after the acceptance window expires.</p></div>
          <div><span>Undelivered job</span><p>If no delivery arrives by the deadline, the buyer may reclaim the escrowed funds.</p></div>
        </div>
        <div className="workspace-notice"><ShieldAlert size={17}/><p><strong>Current limitation.</strong> The Rust contract exists, but no deployed testnet address or live settlement transaction is currently verified. x402 is not treated as escrow and is not shown as the active payment rail.</p></div>
      </section>
    </div>
  );
}
