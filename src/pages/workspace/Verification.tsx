import { OwnerProofConsole } from "../../components/OwnerProofConsole";

export function Verification() {
  return (
    <div className="workspace-page workspace-verification-page">
      <div className="workspace-page-heading"><div><div className="workspace-eyebrow">CONCORDIUM IDENTITY FOUNDATION</div><h1>Owner proof</h1><p>Verify control of the Concordium account associated with a CIS-8004 agent owner. The existing challenge is still tied to the previous access flow, not yet to a new job agreement.</p></div><span className="workspace-readonly-pill">CONCORDIUM TESTNET</span></div>
      <OwnerProofConsole/>
      <div className="workspace-notice"><strong>Proof boundary:</strong><p>A valid signature proves control of the Concordium account key that signed the exact challenge. It does not establish age, nationality, uniqueness, professional competence, or any other identity attribute. Job-bound authorization is a required next step.</p></div>
    </div>
  );
}
