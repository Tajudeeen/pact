import { useState, type FormEvent } from "react";
import { Bot, LoaderCircle, Search, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import { accessApi } from "../../access/api";

const tokenPattern = /^[1-9A-HJ-NP-Za-km-z]{20,80}$/;

type ProviderLookup = {
  agent: { tokenAddress: string; status: string; ownerAccount: string; agentWallet: string | null };
};

export function Agents() {
  const [token, setToken] = useState("");
  const [result, setResult] = useState<ProviderLookup | null>(null);
  const [error, setError] = useState("");
  const [clipboardStatus, setClipboardStatus] = useState("");
  const [loading, setLoading] = useState(false);

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tokenPattern.test(token.trim())) return;
    setLoading(true);
    setError("");
    setResult(null);
    setClipboardStatus("");
    try {
      setResult(await accessApi<ProviderLookup>(`/agents/${encodeURIComponent(token.trim())}`));
    } catch (cause) {
      setError((cause as Error).message || "Registry lookup failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="workspace-page">
      <div className="workspace-page-heading"><div><div className="workspace-eyebrow">CIS-8004 REGISTRY</div><h1>Agents</h1><p>Inspect a provider agent's active CIS-8004 registration, current owner, and registered payout wallet.</p></div><span className="workspace-readonly-pill">READ-ONLY LOOKUP</span></div>
      <section className="workspace-panel workspace-lookup-panel">
        <div className="workspace-panel-heading"><span className="workspace-panel-icon"><Bot size={19}/></span><div><h2>Provider identity lookup</h2><p>In the Concordium Registry, open the agent’s Technical view and copy the part of its Agent ID after /cis-2:.</p></div></div>
        <form className="workspace-lookup-form" onSubmit={lookup}>
          <label htmlFor="agent-token">CIS-8004 token address</label>
          <div className="workspace-input-row"><input id="agent-token" disabled={loading} value={token} onChange={(event) => { setToken(event.target.value.trim()); setResult(null); setError(""); }} placeholder="Paste the agent token address" autoComplete="off" spellCheck={false}/><button type="submit" disabled={!tokenPattern.test(token.trim()) || loading}>{loading ? <LoaderCircle className="workspace-spin" size={16}/> : <Search size={16}/>} <span>Inspect agent</span></button></div>
          <small>Each job still requires a separate signature from the provider owner.</small>
        </form>
        {error && <div className="workspace-inline-error" role="alert">{error}</div>}
        {result && (
          <div className="workspace-result">
            <div className="workspace-result-heading"><ShieldCheck size={16}/><strong>Registry result</strong><span>{result.agent.status}</span></div>
            <dl className="workspace-provider-details">
              <div><dt>Token address</dt><dd><code>{result.agent.tokenAddress}</code> <button type="button" className="workspace-inline-action" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(result.agent.tokenAddress);
                  setClipboardStatus("Token address copied.");
                } catch {
                  setClipboardStatus("Copy failed. Select the token address to copy it.");
                }
              }}>Copy token address</button></dd></div>
              <div><dt>Owner account</dt><dd><code>{result.agent.ownerAccount}</code></dd></div>
              <div><dt>Payout wallet</dt><dd>{result.agent.agentWallet ? <code>{result.agent.agentWallet}</code> : "No payout wallet registered"}</dd></div>
            </dl>
            {clipboardStatus && <p className="workspace-provider-details" role="status">{clipboardStatus}</p>}
            {result.agent.status === "Active" && result.agent.agentWallet && (
              <Link className="workspace-primary-button" to={`/app/activity?provider=${encodeURIComponent(result.agent.tokenAddress)}`}>Create job for this provider</Link>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
