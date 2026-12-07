import { Link } from "react-router";
import { useEffect, useState } from "react";
import { Coins, RefreshCw, ShieldAlert } from "lucide-react";
import { accessApi } from "../../access/api";

type EscrowConfig = {
  configured: boolean;
  network: string;
  contract: { index: string; subindex: string } | null;
};

export function Payments() {
  const [config, setConfig] = useState<EscrowConfig | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    accessApi<EscrowConfig>("/jobs/escrow/config", { signal: controller.signal })
      .then(setConfig)
      .catch((cause: Error) => {
        if (!controller.signal.aborted) setError(cause.message || "Escrow configuration check failed.");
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
          <p>Check which contract Pact uses for Concordium testnet escrow. Job funding and settlement are shown on the Jobs page.</p>
        </div>
        <span className="workspace-readonly-pill">TESTNET</span>
      </div>
      <section className="workspace-panel">
        <div className="workspace-panel-heading">
          <span className="workspace-panel-icon"><Coins size={19}/></span>
          <div><h2>Settlement implementation</h2><p>The first release uses native CCD held by a Concordium contract.</p></div>
        </div>
        {loading && <p className="workspace-muted">Checking escrow configuration…</p>}
        {error && <div className="workspace-inline-error" role="alert">{error}<button onClick={() => setRevision((value) => value + 1)}><RefreshCw size={13}/> Retry</button></div>}
        {!loading && !error && config && (
          <>
            <div className={`workspace-payment-state ${config.configured ? "is-enabled" : "is-disabled"}`}>
              <i/> {config.configured ? "Testnet escrow configured" : "Testnet escrow unavailable"}
            </div>
            {config.contract && <p>Contract instance <code>{config.contract.index},{config.contract.subindex}</code></p>}
          </>
        )}
        <div className="workspace-evidence-table">
          <div><span>Funding</span><p>Buyer deposits the exact agreed CCD amount into the deployed contract before work starts.</p></div>
          <div><span>Buyer acceptance</span><p>Buyer acceptance within the window releases funds to the fixed provider payout wallet.</p></div>
          <div><span>Acceptance timeout</span><p>Anyone may trigger provider payout after the acceptance window expires.</p></div>
          <div><span>Undelivered job</span><p>If no delivery arrives by the deadline, the buyer may reclaim the escrowed funds.</p></div>
        </div>
        <div className="workspace-notice"><ShieldAlert size={17}/><p><strong>Job verification.</strong> Pact checks finalized Concordium transactions before marking a job funded or settled.</p></div>
        <Link to="/app/activity" className="workspace-back-link">View job funding and settlement</Link>
      </section>
    </div>
  );
}
