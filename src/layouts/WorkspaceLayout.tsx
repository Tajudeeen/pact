import { useEffect, useRef, useState } from "react";
import { Activity, ArrowLeft, ArrowUpRight, Bot, CreditCard, FileCheck2, LayoutDashboard, Menu, ShieldCheck, Settings, X } from "lucide-react";
import { Link, NavLink, Outlet } from "react-router";

const navigation = [
  { to: "/app/overview", label: "Overview", icon: LayoutDashboard },
  { to: "/app/agents", label: "Provider agents", icon: Bot },
  { to: "/app/verification", label: "Identity", icon: ShieldCheck },
  { to: "/app/payments", label: "Escrow", icon: CreditCard },
  { to: "/app/activity", label: "Jobs", icon: Activity },
  { to: "/app/evidence", label: "Build evidence", icon: FileCheck2 },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

export function WorkspaceLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <div className="workspace">
      <aside className={mobileOpen ? "workspace-sidebar is-open" : "workspace-sidebar"}>
        <div className="workspace-sidebar-head">
          <Link to="/" className="workspace-brand" aria-label="Pact public homepage">
            <img src="/pact-mark.svg" alt="" />
            <span>pact<span>.</span></span>
          </Link>
          <button ref={closeRef} className="workspace-icon-button workspace-mobile-close" type="button" aria-label="Close navigation" onClick={() => { setMobileOpen(false); triggerRef.current?.focus(); }}><X size={18}/></button>
        </div>
        <div className="workspace-nav-label">WORKSPACE</div>
        <nav className="workspace-nav" aria-label="Workspace navigation">
          {navigation.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} onClick={() => setMobileOpen(false)} className={({ isActive }) => isActive ? "workspace-nav-link is-active" : "workspace-nav-link"}>
              <Icon size={17} strokeWidth={1.8}/><span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="workspace-sidebar-bottom">
          <div className="workspace-network-indicator"><i/> Concordium Testnet</div>
          <Link to="/" className="workspace-back-link"><ArrowLeft size={15}/> Back to public site</Link>
        </div>
      </aside>

      {mobileOpen && <button className="workspace-scrim" type="button" aria-label="Close navigation overlay" tabIndex={-1} onClick={() => { setMobileOpen(false); triggerRef.current?.focus(); }}/>}

      <div className="workspace-main">
        <header className="workspace-topbar">
          <button ref={triggerRef} className="workspace-icon-button workspace-mobile-trigger" type="button" aria-label="Open navigation" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={19}/></button>
          <div className="workspace-breadcrumb"><span>PACT / AGENT WORK</span><b>/</b><strong>WORKSPACE</strong></div>
          <div className="workspace-topbar-right"><span className="workspace-mode"><i/> TESTNET ENVIRONMENT</span><a href="https://github.com/Tajudeeen/pact" target="_blank" rel="noreferrer" aria-label="Pact source repository"><ArrowUpRight size={16}/></a></div>
        </header>
        <main className="workspace-content"><Outlet/></main>
        <footer className="workspace-footer">
          <small>© {new Date().getFullYear()} Pact</small>
          <nav aria-label="Workspace footer">
            <Link to="/app/settings">Testnet settings</Link>
            <Link to="/app/evidence">Verification guide</Link>
            <a href="https://github.com/Tajudeeen/pact" target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={13}/></a>
          </nav>
        </footer>
      </div>
    </div>
  );
}
