import { useEffect, useState } from "react";
import { CreditCard, RefreshCw, ShieldAlert } from "lucide-react";
import { accessApi } from "../../access/api";

type PaymentHealth = Record<string, unknown>;

export function Payments() {
  const [health, setHealth] = useState<PaymentHealth | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    accessApi<PaymentHealth>("/access/payment-health", { signal: controller.signal })
      .then(setHealth)
      .catch((cause: Error) => { if (!controller.signal.aborted) setError(cause.message || "Payment health check failed."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  const configured =
    health?.facilitatorConfigured === true &&
    (health?.payments === "configured" || health?.paymentsEnabled === true) &&
    health?.x402 !== "not-deployed";
  return (
    <div className="workspace-page">
      <div className="workspace-page-heading"><div><div className="workspace-eyebrow">X402 · CONDITIONAL SETTLEMENT</div><h1>Settlement</h1><p>Inspect the existing x402 facilitator readiness. x402 alone does not provide conditional escrow, and this page never submits or simulates a payment.</p></div><span className="workspace-readonly-pill">READ-ONLY STATUS</span></div>
      <section className="workspace-panel">
        <div className="workspace-panel-heading"><span className="workspace-panel-icon"><CreditCard size={19}/></span><div><h2>Payment rail status</h2><p>Live response from the existing facilitator payment-health endpoint.</p></div></div>
        {loading && <p className="workspace-muted">Checking facilitator configuration…</p>}
        {error && <div className="workspace-inline-error" role="alert">{error}<button onClick={() => setRevision((value) => value + 1)}><RefreshCw size={13}/> Retry</button></div>}
        {!loading && !error && health && <>
          <div className={configured ? "workspace-payment-state is-enabled" : "workspace-payment-state is-disabled"}><i/>{configured ? "x402 facilitator configured" : "x402 not configured"}</div>
          <pre className="workspace-health-json">{JSON.stringify(health, null, 2)}</pre>
          {!configured && <div className="workspace-notice"><ShieldAlert size={17}/><p><strong>Agent-job settlement remains unavailable.</strong> The facilitator is not yet deployed and configured for the new escrow contract. Pact still needs a contract that holds funds, enforces acceptance/timeout rules, and emits verifiable settlement events.</p></div>}
        </>}
      </section>
    </div>
  );
}
