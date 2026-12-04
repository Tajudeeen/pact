import { FileCheck2, ReceiptText } from "lucide-react";

export function ActivityPage() {
  return (
    <div className="workspace-page">
      <div className="workspace-page-heading">
        <div>
          <div className="workspace-eyebrow">JOB RECORDS · PORTABLE EVIDENCE</div>
          <h1>Jobs & evidence</h1>
          <p>Pact stores immutable job agreements and scoped job records. Portable completion receipts still require signed delivery evidence and verified chain settlement.</p>
        </div>
        <span className="workspace-readonly-pill">API FOUNDATION</span>
      </div>
      <section className="workspace-empty-state">
        <span><ReceiptText size={22}/></span>
        <div className="workspace-eyebrow">RECEIPT VERIFICATION REQUIRED</div>
        <h2>Job records are ahead of portable receipts.</h2>
        <p>The authenticated job API and SQL persistence are implemented. The browser workflow, job-bound owner authorization, signed delivery receipt, and independent receipt-verification endpoint are still required before completed work can be presented as verified.</p>
        <div className="workspace-contract">
          <code>GET /api/jobs</code>
          <small>Authenticated buyer job listing. Provider-scoped reads are available through the provider route. These records do not prove escrow funding or settlement.</small>
        </div>
      </section>
      <div className="workspace-notice"><FileCheck2 size={17}/><p><strong>Evidence rule.</strong> A job row or backend status is not proof that funds moved. Settlement must be checked against the deployed contract and finalized Concordium transaction.</p></div>
    </div>
  );
}
