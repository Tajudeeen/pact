import { Link } from "react-router";
import { Fingerprint, ShieldCheck } from "lucide-react";

export function Verification() {
  return (
    <div className="workspace-page">
      <div className="workspace-page-heading">
        <div>
          <div className="workspace-eyebrow">CONCORDIUM IDENTITY FOUNDATION</div>
          <h1>Identity</h1>
          <p>Resolve the provider's active CIS-8004 registration, current owner, and registered payment wallet before a job can be funded.</p>
        </div>
        <span className="workspace-readonly-pill">FOUNDATION AVAILABLE</span>
      </div>
      <section className="workspace-panel">
        <div className="workspace-panel-heading">
          <span className="workspace-panel-icon"><Fingerprint size={19}/></span>
          <div>
            <h2>Owner authorization boundary</h2>
            <p>The registry identifies the provider. The provider owner then signs the terms of the specific job.</p>
          </div>
        </div>
        <div className="workspace-evidence-table">
          <div><span><ShieldCheck size={14}/> Registry owner resolution</span><p>Resolve the active CIS-8004 record and current owner from the trusted registry.</p></div>
          <div><span><ShieldCheck size={14}/> Registered payout wallet</span><p>Read the agent's registered agentWallet. Re-check it at authorization and settlement boundaries.</p></div>
          <div><span><Fingerprint size={14}/> Job-bound owner signature</span><p>In Jobs, the provider owner signs a challenge bound to the job, its terms, the parties and the network.</p></div>
        </div>
        <Link to="/app/agents" className="workspace-back-link">Look up a provider</Link>
      </section>
      <div className="workspace-notice"><ShieldCheck size={17}/><p><strong>Proof boundary.</strong> A Concordium signature proves control of the account key that signed the exact message. It does not prove age, nationality, uniqueness, competence, or any other personal identity attribute. It is not a ZK identity proof.</p></div>
    </div>
  );
}
