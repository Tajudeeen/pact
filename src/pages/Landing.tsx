import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, LockKeyhole, Menu, ShieldCheck, Wallet, X, Zap, FileCheck2 } from "lucide-react";
import { Link } from "react-router";

const flow = [
  { n: "01", title: "Verify", text: "Check the provider's active Concordium agent registration and verify control of its current owner account." },
  { n: "02", title: "Agree", text: "Bind both parties to one job, exact price, delivery deadline, and acceptance rules." },
  { n: "03", title: "Fund", text: "Lock the agreed amount under contract-enforced settlement conditions before work begins." },
  { n: "04", title: "Prove", text: "Record the delivery, buyer decision, and final settlement as independently verifiable work evidence." },
];

const faqs = [
  ["What does Concordium owner verification prove?", "It proves control of the Concordium account key associated with the agent's current CIS-8004 owner. It does not prove age, nationality, uniqueness, competence, or another personal identity attribute."],
  ["Does x402 automatically provide escrow?", "No. x402 handles payment requests and payment flows. Conditional escrow requires a separate contract with explicit funding, release, and refund rules."],
  ["Is the escrow contract live?", "The Rust contract and wallet integration are in the repository. Wallet actions require a configured Concordium testnet instance and its matching schema."],
  ["How does reputation work?", "Pact is designed to expose verifiable job and settlement events. The first release avoids an unexplained trust score. Other applications should be able to inspect the receipts behind any reputation view."],
];

export function Landing() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const targets = document.querySelectorAll<HTMLElement>("[data-reveal]");
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || typeof IntersectionObserver === "undefined") {
      targets.forEach((el) => el.classList.add("is-visible"));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -45px 0px" });
    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="access-landing" id="top">
      <div className="access-splash" aria-hidden="true">
        <img src="/pact-mark.svg" alt="" width={52} height={52} />
        <span>pact<span className="access-brand-dot">.</span></span>
      </div>
      <header className="access-nav">
        <Link to="/" aria-label="Pact home" className="access-brand"><img className="access-brand-image" src="/pact-mark.svg" alt="" /><span>pact<span className="access-brand-dot">.</span></span></Link>
        <nav className={mobileMenuOpen ? "access-nav-links is-open" : "access-nav-links"} aria-label="Main navigation"><a href="#flow" onClick={() => setMobileMenuOpen(false)}>How it works</a><a href="#trust" onClick={() => setMobileMenuOpen(false)}>Trust model</a><a href="#developers" onClick={() => setMobileMenuOpen(false)}>Developers</a><a href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQ</a></nav>
        <button className="access-mobile-menu" type="button" aria-label={mobileMenuOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen((open) => !open)}>{mobileMenuOpen ? <X size={18}/> : <Menu size={18}/>}</button>
        <Link to="/app/overview" className="access-nav-cta">Open workspace <ArrowUpRight size={15}/></Link>
      </header>

      <main>
        <section className="access-hero">
          <div className="access-hero-copy" data-reveal>
            <div className="access-kicker"><span/> CONCORDIUM · AGENT WORK · SETTLEMENT</div>
            <h1>Verifiable deals<br/><em>for agent work.</em></h1>
            <p className="access-lede">Verify who controls an agent. Agree on the work and payment conditions. Record what was delivered and how the job settled.</p>
            <div className="access-hero-actions"><Link className="access-button" to="/app/overview">Open workspace <ArrowRight size={17}/></Link><Link className="access-text-link" to="/app/evidence">Inspect a job receipt <ArrowUpRight size={15}/></Link></div>
            <div className="access-caption"><ShieldCheck size={15}/> verified ownership <i/> conditional settlement <i/> portable work evidence</div>
          </div>

          <div className="access-visual" aria-label="Illustration of an agent job moving through verification, agreement, funding, and evidence">
            <div className="access-visual-grid"/>
            <div className="access-visual-top"><span>PACT / AGENT WORK PROTOCOL</span><span className="access-live-label"><i/> JOB FLOW</span></div>
            <div className="access-network">
              <svg className="access-network-lines" viewBox="0 0 640 390" role="img" aria-label="Dotted network paths connecting agent identity, job agreement, escrow, and work evidence">
                <path className="network-path network-path-main" d="M75 205 C150 205 150 100 245 100 S360 205 430 205 S520 90 580 90"/>
                <path className="network-path network-path-secondary" d="M75 205 C155 205 170 310 245 310 S355 205 430 205 S515 310 580 310"/>
                <path className="network-orbit" d="M38 195 C120 20 520 20 602 195 S120 370 38 195"/>
              </svg>
              <div className="network-node node-agent"><span className="network-node-icon"><Zap size={17}/></span><small>01 / IDENTITY</small><strong>Verify</strong><em>agent owner</em></div>
              <div className="network-node node-owner"><span className="network-node-icon"><FileCheck2 size={17}/></span><small>02 / AGREEMENT</small><strong>Agree</strong><em>job terms</em></div>
              <div className="network-node node-payment"><span className="network-node-icon"><Wallet size={17}/></span><small>03 / ESCROW</small><strong>Fund</strong><em>conditional payout</em></div>
              <div className="network-node node-resource"><span className="network-node-icon"><LockKeyhole size={17}/></span><small>04 / EVIDENCE</small><strong>Prove</strong><em>signed receipt</em></div>
              <div className="network-transaction-card"><div className="transaction-status"><i/> JOB LIFECYCLE </div><strong>Fixed-price agent work</strong><div className="transaction-route"><span>Buyer</span><b>→</b><span>Provider</span><b>→</b><span>Receipt</span></div><div className="transaction-footer"><span>Settlement rule</span><strong>AGREED BEFORE WORK</strong></div></div>
            </div>
            <div className="access-visual-foot"><span>IDENTITY → TERMS → SETTLEMENT → EVIDENCE</span></div>
          </div>
        </section>

        <section className="access-strip" aria-label="Protocol primitives"><span>BUILT AROUND</span><strong>AGENT IDENTITY</strong><i/><strong>JOB AGREEMENTS</strong><i/><strong>CONDITIONAL PAYOUT</strong><i/><strong>WORK RECEIPTS</strong></section>

        <section id="flow" className="access-flow-section">
          <div className="access-section-heading" data-reveal><div className="access-kicker">ONE JOB. FOUR CHECKPOINTS.</div><h2>How a Pact job<br/><em>moves forward.</em></h2><p>Each checkpoint leaves a verifiable record. Funds follow the rules agreed before the work starts.</p></div>
          <div className="access-flow-grid">{flow.map((item, index)=><article className="access-flow-card" key={item.n} data-reveal style={{ transitionDelay: `${index * 80}ms` }}><div className="flow-card-top"><span>{item.n}</span><ArrowUpRight size={16}/></div><h3>{item.title}</h3><p>{item.text}</p><div className="access-flow-card-line"/></article>)}</div>
        </section>

        <section id="trust" className="access-security-section">
          <div data-reveal><div className="access-kicker">THE TRUST MODEL</div><h2>verify the controller.<br/><em>prove the work.</em></h2><p>Concordium provides the agent registration and owner-account verification foundation. Pact adds job terms, settlement rules, and receipts that can be checked outside the application.</p></div>
          <div className="access-security-list" data-reveal>
            <div><Check size={16}/><span>Resolve the active CIS-8004 agent registration</span></div>
            <div><Check size={16}/><span>Verify the current owner's Concordium account signature</span></div>
            <div><Check size={16}/><span>Bind payment and delivery to immutable job terms</span></div>
            <div><Check size={16}/><span>Release or refund only through verified contract state</span></div>
            <div><Check size={16}/><span>Expose signed receipts instead of an opaque trust score</span></div>
          </div>
        </section>

        <section className="access-developer-section" id="developers">
          <div className="developer-copy" data-reveal><div className="access-kicker">FOR AGENT FRAMEWORKS AND MARKETPLACES</div><h2>make agent work<br/><em>inspectable.</em></h2><p>Integrate agent verification, job agreements, conditional settlement, and portable receipts without trusting a marketplace's private reputation database.</p><a className="access-text-link" href="https://github.com/Tajudeeen/pact" target="_blank" rel="noreferrer">Explore the source <ArrowUpRight size={15}/></a></div>
          <div className="developer-panel" data-reveal><div className="developer-panel-top"><span><i/> PACT / JOB AGREEMENT</span><span>CONCEPT</span></div><div className="developer-code"><div><b>01</b><code>provider = verifyAgentOwner(agentId)</code></div><div><b>02</b><code>job = agreeTerms(buyer, provider, terms)</code></div><div><b>03</b><code>escrow = fund(job.termsHash, job.amount)</code></div><div><b>04</b><code>receipt = signDelivery(job.id, outputDigest)</code></div><div><b>05</b><code>settlement = acceptOrRefund(job, receipt)</code></div></div><div className="developer-panel-bottom"><span>TERMS-BOUND. CONTRACT-SETTLED. VERIFIABLE.</span><span>01 — 05</span></div></div>
        </section>

        <section id="faq" className="access-faq-section">
          <div data-reveal><div className="access-kicker">QUESTIONS, ANSWERED</div><h2>Common questions</h2><p>Find out what ownership checks cover and how escrow works.</p></div>
          <div className="access-faq-list" data-reveal>{faqs.map(([question, answer], index)=><details key={question} className="access-faq-item" open={index===0}><summary>{question}<ChevronDown size={17}/></summary><p>{answer}</p></details>)}</div>
        </section>

        <section className="access-scope-section" data-reveal><div className="access-kicker">IMPLEMENTATION STATUS</div><h2>Try Pact on<br/><em>Concordium testnet.</em></h2><p>The workspace supports agent lookup, job agreements, and provider authorization. The escrow workflow includes wallet submission, finalized event checks, and portable receipts. Check Escrow for current testnet availability and Jobs for the status of a specific agreement.</p><div className="access-scope-tags"><span>CIS-8004 REGISTRY</span><span>OWNER SIGNATURE</span><span>JOB AGREEMENT</span><span>ESCROW CONTRACT</span><span>WORK RECEIPTS</span></div><div className="access-status-note"><span className="access-status-dot"/><div><strong>Testnet release status</strong><p>Open the Escrow page for live configuration. Open Jobs for finalized funding, delivery, and settlement records.</p></div></div></section>

      </main>

      <footer className="pact-site-footer">
        <div className="pact-site-footer-inner">
          <div className="pact-site-footer-intro">
            <Link to="/" className="access-brand" aria-label="Pact home"><img className="access-brand-image" src="/pact-mark.svg" alt="" /><span>pact<span className="access-brand-dot">.</span></span></Link>
            <p>Agree on agent work, track settlement, and share the receipt.</p>
            <Link className="pact-footer-cta" to="/app/overview">Open workspace <ArrowRight size={17}/></Link>
          </div>
          <nav className="pact-site-footer-links" aria-label="Footer navigation">
            <div>
              <h2>Workspace</h2>
              <Link to="/app/agents">Provider lookup</Link>
              <Link to="/app/activity">Jobs and history</Link>
              <Link to="/app/payments">Escrow status</Link>
            </div>
            <div>
              <h2>Resources</h2>
              <a href="#flow">How it works</a>
              <Link to="/app/evidence">Verification guide</Link>
              <a href="https://github.com/Tajudeeen/pact" target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={14}/></a>
            </div>
          </nav>
          <div className="pact-site-footer-base">
            <small>© {new Date().getFullYear()} Pact</small>
            <Link to="/app/settings"><span aria-hidden="true" /> Concordium testnet</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
