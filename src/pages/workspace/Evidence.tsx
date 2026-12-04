import { ArrowUpRight, Check, Copy, ExternalLink, FileWarning, Terminal } from "lucide-react";
import { useState } from "react";

type Command = { label: string; command: string; proves: string };

const commands: Command[] = [
  { label: "Access API health", command: "curl -s https://pact-access.vercel.app/api/health", proves: "Checks the existing Worker and D1 foundation. It does not prove an agent job or escrow settlement." },
  { label: "x402 readiness", command: "curl -s https://pact-access.vercel.app/api/access/payment-health", proves: "Checks the previous facilitator endpoint. A healthy response is not a funded escrow." },
  { label: "CIS-8004 registry lookup", command: "curl -s https://pact-access.vercel.app/api/access/registry/<CIS-8004-TOKEN-ADDRESS>", proves: "Re-checks the trusted registry record and current agent binding." },
  { label: "Reproduce the existing codebase", command: "pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm build", proves: "Type check, tests, and production build from a fresh clone." },
];

const verified: Array<[string, string]> = [
  ["CIS-8004 registry adapter", "Existing implementation validates the configured registry record and Agent Card."],
  ["Owner account proof", "Existing request-bound challenge and server-side signature verification are implemented. The challenge is not yet bound to a new job agreement."],
  ["Cloudflare foundation", "Existing Worker and D1 infrastructure support the previous Pact Access flow."],
  ["x402 facilitator source", "Facilitator and buyer-agent source exist. Live escrow funding and settlement have not been demonstrated."],
];

const gaps: Array<[string, string]> = [
  ["Job agreements and lifecycle", "Not implemented as the new product. Terms hashing, funding state, delivery, acceptance, and timeout rules are required."],
  ["Concordium escrow contract", "Not implemented or deployed. No funds are held under conditional settlement today."],
  ["x402-to-escrow integration", "Not demonstrated. Direct x402 settlement to a seller is not escrow."],
  ["Portable work receipts", "Receipt schema, signature verification, and evidence API are still required."],
  ["Live end-to-end agent job", "No completed testnet job, contract settlement transaction, or independently verifiable work receipt exists yet."],
];

export function Evidence() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      setCopied(null);
    }
  };

  return (
    <div className="workspace-page">
      <div className="workspace-page-heading">
        <div>
          <div className="workspace-eyebrow">IMPLEMENTATION EVIDENCE</div>
          <h1>Evidence</h1>
          <p>Separate reusable infrastructure from the features still required for agent work and conditional settlement.</p>
        </div>
        <span className="workspace-readonly-pill">READ-ONLY</span>
      </div>

      <section className="workspace-section">
        <div className="workspace-section-heading"><div><h2>Re-check the existing foundation</h2><p>These commands inspect the previous live integration, not a completed agent-job flow.</p></div></div>
        <div className="workspace-command-grid">
          {commands.map(({ label, command, proves }) => (
            <article key={label} className="workspace-panel workspace-command-card">
              <div className="workspace-command-head"><span><Terminal size={16} /></span><strong>{label}</strong><button type="button" aria-label={`Copy command: ${label}`} onClick={() => copy(command, label)}>{copied === label ? <Check size={15} /> : <Copy size={15} />}</button></div>
              <code>{command}</code>
              <p>{proves}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="workspace-section">
        <div className="workspace-section-heading"><div><h2>Reusable implementation</h2><p>Existing code that can support the new protocol after it is adapted.</p></div></div>
        <div className="workspace-panel"><div className="workspace-evidence-table">{verified.map(([title, detail]) => <div key={title}><span><Check size={14} /> {title}</span><p>{detail}</p></div>)}</div></div>
      </section>

      <section className="workspace-section">
        <div className="workspace-section-heading"><div><h2>Required before the new demo is real</h2><p>These are implementation gaps, not optional polish.</p></div></div>
        <div className="workspace-panel"><div className="workspace-evidence-table is-gaps">{gaps.map(([title, detail]) => <div key={title}><span><FileWarning size={14} /> {title}</span><p>{detail}</p></div>)}</div></div>
      </section>

      <div className="workspace-notice">
        <ExternalLink size={17} />
        <p><strong>Submission honesty.</strong> Do not present the old protected-resource flow as escrow, a direct payment as conditional settlement, or an owner signature as a human-identity ZK proof. See <a href="https://github.com/Tajudeeen/pact" target="_blank" rel="noreferrer">the repository <ArrowUpRight size={12} /></a> and <code>docs/MIGRATION_STATUS.md</code>.</p>
      </div>
    </div>
  );
}
