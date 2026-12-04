import { useState, type FormEvent } from "react";
import { Bot, LoaderCircle, Search, ShieldCheck } from "lucide-react";
import { accessApi } from "../../access/api";

const tokenPattern = /^[1-9A-HJ-NP-Za-km-z]{20,80}$/;

export function Agents() {
  const [token, setToken] = useState("");
  const [result, setResult] = useState<unknown>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tokenPattern.test(token.trim())) return;
    setLoading(true);
    setError("");
    setResult(null);
    try {
      setResult(await accessApi<unknown>(`/access/registry/${encodeURIComponent(token.trim())}`));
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
        <div className="workspace-panel-heading"><span className="workspace-panel-icon"><Bot size={19}/></span><div><h2>Provider identity lookup</h2><p>Use the CIS-8004 token address. Owner and agentWallet values are resolved by the trusted registry adapter.</p></div></div>
        <form className="workspace-lookup-form" onSubmit={lookup}>
          <label htmlFor="agent-token">CIS-8004 token address</label>
          <div className="workspace-input-row"><input id="agent-token" value={token} onChange={(event) => { setToken(event.target.value.trim()); setResult(null); setError(""); }} placeholder="Paste the agent token address" autoComplete="off" spellCheck={false}/><button type="submit" disabled={!tokenPattern.test(token.trim()) || loading}>{loading ? <LoaderCircle className="workspace-spin" size={16}/> : <Search size={16}/>} <span>Inspect agent</span></button></div>
          <small>The lookup validates the configured registry record and Agent Card. It does not prove that the owner authorized a specific job.</small>
        </form>
        {error && <div className="workspace-inline-error" role="alert">{error}</div>}
        {result !== null && <div className="workspace-result"><div className="workspace-result-heading"><ShieldCheck size={16}/><strong>Live registry evidence</strong><span>LIVE RESPONSE</span></div><pre>{JSON.stringify(result, null, 2)}</pre></div>}
      </section>
      <div className="workspace-notice"><ShieldCheck size={17}/><p><strong>Trust boundary.</strong> This is the reusable identity foundation. Before a job is funded, the job flow must bind a fresh owner proof to the exact job terms and re-check the current agentWallet.</p></div>
    </div>
  );
}
