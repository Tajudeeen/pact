import { useEffect, useState } from "react";
import { Activity, ArrowRight, Bot, CreditCard, RefreshCw, ShieldCheck } from "lucide-react";
import { Link } from "react-router";
import { accessApi } from "../../access/api";

type ProbeState = "checking" | "ready" | "limited" | "unavailable";
type Probe = {
  state: ProbeState;
  detail: string;
  evidence: string[];
  checkedAt: string | null;
};
type Interpretation = {
  state: "ready" | "limited";
  detail: string;
  evidence: string[];
};
type Interpret = (result: Record<string, unknown>) => Interpretation;

const interpretHealth: Interpret = (result) => {
  const healthy = result.status === "ok" && result.storage === "ready";
  return {
    state: healthy ? "ready" : "limited",
    detail: healthy
      ? "Pact API is responding and its configured storage is available"
      : "Pact API responded, but its health payload reports a dependency issue",
    evidence: [
      `status: ${typeof result.status === "string" ? result.status : "unknown"}`,
      `storage: ${typeof result.storage === "string" ? result.storage : "unknown"}`,
    ],
  };
};

const interpretJobAuth: Interpret = (result) => ({
  state: "ready",
  detail: result.authenticated === true
    ? "Job API session is authenticated"
    : "Job API is responding. Sign in with Concordium to access private job records.",
  evidence: [
    `authenticated: ${String(result.authenticated === true)}`,
    `account: ${typeof result.account === "string" ? result.account : "not signed in"}`,
  ],
});

function useProbe(path: string, interpret: Interpret) {
  const [probe, setProbe] = useState<Probe>({
    state: "checking",
    detail: "Checking service…",
    evidence: [],
    checkedAt: null,
  });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setProbe({ state: "checking", detail: "Checking service…", evidence: [], checkedAt: null });
    accessApi<Record<string, unknown>>(path, { signal: controller.signal })
      .then((result) =>
        setProbe({ ...interpret(result), checkedAt: new Date().toISOString() }),
      )
      .catch((error: Error) => {
        if (!controller.signal.aborted)
          setProbe({
            state: "unavailable",
            detail: error.message || "Service check failed",
            evidence: [],
            checkedAt: new Date().toISOString(),
          });
      });
    return () => controller.abort();
  }, [path, revision, interpret]);
  return { ...probe, retry: () => setRevision((value) => value + 1) };
}

const stateLabels: Record<ProbeState, string> = {
  checking: "Checking",
  ready: "Ready",
  limited: "Not configured",
  unavailable: "Unavailable",
};
const stateDots: Record<ProbeState, string> = {
  checking: "is-pending",
  ready: "is-good",
  limited: "is-pending",
  unavailable: "is-bad",
};

function StatusCard({ title, probe }: { title: string; probe: ReturnType<typeof useProbe> }) {
  return (
    <article className="workspace-status-card">
      <div className="workspace-status-card-top">
        <span>{title}</span>
        <i className={stateDots[probe.state]} />
      </div>
      <strong>{stateLabels[probe.state]}</strong>
      <p>{probe.detail}</p>
      {probe.evidence.length > 0 && (
        <ul className="workspace-evidence-list" aria-label={`${title} response fields`}>
          {probe.evidence.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      <small>
        {probe.checkedAt
          ? `Checked ${new Date(probe.checkedAt).toLocaleTimeString()}`
          : "Live endpoint check"}
      </small>
      {probe.state === "unavailable" && (
        <button className="workspace-inline-action" onClick={probe.retry}>
          <RefreshCw size={13} /> Retry check
        </button>
      )}
    </article>
  );
}

export function Overview() {
  const access = useProbe("/health", interpretHealth);
  const jobs = useProbe("/jobs/auth/session", interpretJobAuth);
  return (
    <div className="workspace-page">
      <div className="workspace-page-heading">
        <div>
          <div className="workspace-eyebrow">SYSTEM OVERVIEW</div>
          <h1>Workspace</h1>
          <p>Verify a provider, agree on the work, and follow the job through testnet settlement.</p>
        </div>
      </div>
      <section className="workspace-section">
        <div className="workspace-section-heading">
          <div>
            <h2>Start here</h2>
            <p>Use the same workspace as a buyer or a provider owner.</p>
          </div>
        </div>
        <div className="workspace-action-grid">
          <Link to="/app/agents" className="workspace-action-card"><span><Bot size={18} /></span><div><strong>Verify a provider</strong><p>Check the registered owner and payout wallet.</p></div><ArrowRight size={16} /></Link>
          <Link to="/app/verification" className="workspace-action-card"><span><ShieldCheck size={18} /></span><div><strong>Understand authorization</strong><p>See what a provider signs before a job can be funded.</p></div><ArrowRight size={16} /></Link>
          <Link to="/app/payments" className="workspace-action-card"><span><CreditCard size={18} /></span><div><strong>Native CCD escrow</strong><p>Check the configured escrow contract and settlement rules.</p></div><ArrowRight size={16} /></Link>
          <Link to="/app/activity" className="workspace-action-card"><span><Activity size={18} /></span><div><strong>Open jobs</strong><p>Create an agreement, open your provider inbox, or inspect a receipt.</p></div><ArrowRight size={16} /></Link>
        </div>
      </section>
      <section className="workspace-section">
        <div className="workspace-section-heading">
          <div>
            <h2>Service health</h2>
            <p>
              Check the API connection and your wallet session.
            </p>
          </div>
        </div>
        <div className="workspace-status-grid">
          <StatusCard title="Pact API · Worker + SQLite" probe={access} />
          <StatusCard title="Authenticated job API" probe={jobs} />
        </div>
      </section>

    </div>
  );
}
