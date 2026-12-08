import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { accessApi } from "../../access/api";

type ChainReference = { transactionHash: string };
type EvidenceBundle = {
  status: string;
  funding: ChainReference;
  delivery: ChainReference | null;
  settlement: ChainReference | null;
  refund: ChainReference | null;
  deliveryReceipt: { outputUri: string; outputDigest: string } | null;
};

export function Evidence() {
  const [params] = useSearchParams();
  const [jobId, setJobId] = useState(params.get("job") ?? "");
  const [result, setResult] = useState<{ path: string; evidence: EvidenceBundle } | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function inspect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!jobId.trim()) return;
    const path = `/evidence/${encodeURIComponent(jobId.trim())}`;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      setResult({ path, evidence: await accessApi<EvidenceBundle>(path) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load this job’s evidence.");
    } finally {
      setLoading(false);
    }
  }

  const evidence = result?.evidence;
  const deliverable = evidence?.deliveryReceipt;
  return (
    <div className="workspace-page">
      <header className="workspace-page-heading">
        <div><h1>Job evidence</h1><p>Inspect a public Concordium testnet receipt without connecting a wallet.</p></div>
      </header>
      <section className="workspace-panel workspace-lookup-panel">
        <form className="workspace-lookup-form" onSubmit={inspect}>
          <label htmlFor="evidence-job-id">Pact job ID</label>
          <div className="workspace-input-row">
            <input id="evidence-job-id" value={jobId} required maxLength={150} disabled={loading}
              onChange={(event) => setJobId(event.target.value)} placeholder="job_…" />
            <button type="submit" disabled={loading}>{loading ? "Loading…" : "Inspect receipt"}</button>
          </div>
        </form>
        {error && <p className="workspace-inline-error" role="alert">{error}</p>}
        {evidence && result && (
          <div className="workspace-result">
            <h2>{evidence.status === "RELEASED" && evidence.settlement ? "Payout recorded"
              : evidence.status === "REFUNDED" && evidence.refund ? "Refund recorded" : "Delivery recorded"}</h2>
            <dl className="workspace-provider-details">
              {([["Funding", evidence.funding], ["Delivery", evidence.delivery],
                ["Payout", evidence.settlement], ["Refund", evidence.refund]] as const).map(([label, reference]) =>
                reference && <div key={label}><dt>{label}</dt><dd><code>{reference.transactionHash}</code></dd></div>
              )}
              {deliverable && <div><dt>Deliverable SHA-256</dt><dd><code>{deliverable.outputDigest}</code></dd></div>}
            </dl>
            {deliverable?.outputUri.startsWith("https://") && <p><a href={deliverable.outputUri} target="_blank" rel="noreferrer">Open signed deliverable</a></p>}
            <p><a href={`/api${result.path}`} download="pact-evidence.json">Download evidence JSON</a></p>
          </div>
        )}
      </section>
      <p className="workspace-muted">The receipt shows the evidence Pact recorded. Use the independent verifier to check it against Concordium and the deliverable bytes.</p>
      <a href="https://github.com/Tajudeeen/pact#verify-evidence">Independent verification instructions</a>
    </div>
  );
}
