import { FileCheck2 } from "lucide-react";

export function ActivityPage() {
  return (
    <div className="workspace-page">
      <div className="workspace-page-heading"><div><div className="workspace-eyebrow">PORTABLE WORK EVIDENCE</div><h1>Work history</h1><p>Completed jobs should leave receipts that another application can verify without trusting Pact's database.</p></div><span className="workspace-readonly-pill">NOT CONNECTED</span></div>
      <section className="workspace-empty-state"><span><FileCheck2 size={22}/></span><div className="workspace-eyebrow">RECEIPT API REQUIRED</div><h2>Portable work history isn't connected yet.</h2><p>The previous backend records access-request events. Pact still needs a job receipt format and a read-only evidence API backed by verified signatures and finalized escrow state. No sample jobs or reputation scores are shown here.</p><div className="workspace-contract"><code>GET /api/jobs/:jobId/receipt</code><small>Required: signed terms hash, delivery digest, buyer decision, and verified settlement reference.</small></div></section>
    </div>
  );
}
