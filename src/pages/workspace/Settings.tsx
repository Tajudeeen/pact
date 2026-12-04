import { Network, ShieldCheck } from "lucide-react";

const config = [
  ["Network", "Concordium Testnet"],
  ["Network identifier", "ccd:4221332d34e1694168c2a0c0b3fd0f27"],
  ["CIS-8004 registry", "12802,0"],
  ["Escrow asset", "Native CCD"],
  ["Escrow contract", "Not deployed / address not verified"],
  ["Application state", "Cloudflare Durable Object SQLite"],
  ["Frontend", "React application"],
];

export function Settings() {
  return (
    <div className="workspace-page">
      <div className="workspace-page-heading"><div><div className="workspace-eyebrow">ENVIRONMENT CONFIGURATION</div><h1>Settings</h1><p>Read-only network and deployment boundaries for the current agent-work release.</p></div><span className="workspace-readonly-pill">READ-ONLY</span></div>
      <section className="workspace-panel">
        <div className="workspace-panel-heading"><span className="workspace-panel-icon"><Network size={19}/></span><div><h2>Network configuration</h2><p>Current target configuration. Deployment status is stated separately from configuration.</p></div></div>
        <div className="workspace-config-list">{config.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      </section>
      <div className="workspace-notice"><ShieldCheck size={17}/><p><strong>Security boundary.</strong> Secret values, private keys, and privileged deployment controls never belong in the browser workspace. Contract addresses must be published only after deployment is independently verified.</p></div>
    </div>
  );
}
