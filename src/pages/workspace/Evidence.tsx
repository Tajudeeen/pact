import { ArrowUpRight, Check, Copy, FileWarning, Terminal } from "lucide-react";
import { useState } from "react";

type Command = { label: string; command: string; proves: string };

const commands: Command[] = [
  {
    label: "Root quality checks",
    command: "pnpm install --frozen-lockfile && pnpm typecheck && pnpm test && pnpm build",
    proves: "Reproduces the frontend, API type checks, root tests, and production build.",
  },
  {
    label: "Escrow contract integration suite",
    command: "cd contracts/pact-escrow && cargo concordium test --out ./concordium-out/pact_escrow.wasm.v1",
    proves: "Runs the Concordium contract integration tests and builds the Wasm module. Confirm the dedicated escrow workflow before claiming this passed.",
  },
  {
    label: "Local API health",
    command: "curl -s http://localhost:8787/api/health",
    proves: "Checks that the local Pact API responds. It does not prove job authorization or on-chain settlement.",
  },
  {
    label: "Authenticated buyer jobs",
    command: "curl -s -b cookies.txt http://localhost:8787/api/jobs",
    proves: "Reads the authenticated buyer's job records. A stored agreement is not proof that escrow was funded.",
  },
];

const verified: Array<[string, string]> = [
  ["CIS-8004 registry adapter", "Resolves active registry records, Agent Cards, current owners, and registered agentWallet bindings."],
  ["Concordium signature verifier", "Reusable server-side account-signature verification exists. The current job flow still needs a fresh signature bound to the exact job agreement."],
  ["Job agreement domain", "Validates fixed-price job terms and creates a canonical SHA-256 terms hash."],
  ["Job persistence and API", "SQL persistence and authenticated buyer/provider-scoped job reads are implemented. API records do not control escrow balances."],
  ["Rust escrow contract", "A first-pass native-CCD Concordium contract implements funding, provider delivery, buyer acceptance, timeout release, refund, events, and a read-only view."],
];

const gaps: Array<[string, string]> = [
  ["Job-bound owner authorization", "Bind the current owner signature to job ID, parties, terms hash, network, nonce, and expiry before funding."],
  ["Contract CI verification", "PR #20 adds Concordium entrypoint tests. The workflow result must be checked before this is marked verified."],
  ["Testnet contract deployment", "No deployed escrow address or module reference is published."],
  ["Live settlement", "No independently verified testnet funding, delivery, acceptance, timeout release, or refund transaction is claimed."],
  ["Portable delivery receipt", "Provider-signed receipt format, digest verification, and independent evidence lookup remain outstanding."],
  ["End-to-end browser flow", "The workspace does not yet provide a complete browser-to-chain job lifecycle."],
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
          <h1>Build evidence</h1>
          <p>What exists, what the checks prove, and what still blocks the first complete agent job.</p>
        </div>
        <span className="workspace-readonly-pill">READ-ONLY</span>
      </div>

      <section className="workspace-section">
        <div className="workspace-section-heading"><div><h2>Reproduce the build</h2><p>These commands verify code and local services. They are not live-chain evidence.</p></div></div>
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
        <div className="workspace-section-heading"><div><h2>Implemented foundations</h2><p>Existing code paths that support the current product direction.</p></div></div>
        <div className="workspace-panel"><div className="workspace-evidence-table">{verified.map(([title, detail]) => <div key={title}><span><Check size={14} /> {title}</span><p>{detail}</p></div>)}</div></div>
      </section>

      <section className="workspace-section">
        <div className="workspace-section-heading"><div><h2>Release blockers</h2><p>These are required before Pact can claim a complete, independently verifiable job.</p></div></div>
        <div className="workspace-panel"><div className="workspace-evidence-table is-gaps">{gaps.map(([title, detail]) => <div key={title}><span><FileWarning size={14} /> {title}</span><p>{detail}</p></div>)}</div></div>
      </section>

      <div className="workspace-notice">
        <ArrowUpRight size={17} />
        <p><strong>Evidence boundary.</strong> A passing unit test is not a deployed contract. A job record is not escrow funding. A transaction hash alone is not finality. See <a href="https://github.com/Tajudeeen/pact" target="_blank" rel="noreferrer">the source repository</a> and <code>docs/RELEASE_STATUS.md</code>.</p>
      </div>
    </div>
  );
}
