import { useEffect, useState } from "react";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, LockKeyhole, Menu, ShieldCheck, Wallet, X, Zap, FileCheck2 } from "lucide-react";
import { Link } from "react-router";
import { BrandSplash } from "../components/BrandSplash";

const flow = [
  { n: "01", title: "Verify", text: "Check the provider's active Concordium agent registration and verify control of its current owner account." },
  { n: "02", title: "Agree", text: "Bind both parties to one job, exact price, delivery deadline, and acceptance rules." },
  { n: "03", title: "Fund", text: "Lock the agreed amount under contract-enforced settlement conditions before work begins." },
  { n: "04", title: "Prove", text: "Record the delivery, buyer decision, and final settlement as independently verifiable work evidence." },
];

const faqs = [
  ["What does Concordium owner verification prove?", "It proves control of the Concordium account key associated with the agent's current CIS-8004 owner. It does not prove age, nationality, uniqueness, competence, or another personal identity attribute."],
  ["Does x402 automatically provide escrow?", "No. x402 handles payment requests and payment flows. Conditional escrow requires a separate contract with explicit funding, release, and refund rules."],
  ["Is the escrow contract live?", "A first-pass native-CCD Rust contract exists and entrypoint integration coverage is being added. A passing Wasm build, testnet deployment, and independently verified settlement transactions are still required."],
  ["How does reputation work?", "Pact is designed to expose verifiable job and settlement events. The first release avoids an unexplained trust score. Other applications should be able to inspect the receipts behind any reputation view."],
];

const bars = Array.from({ length: 44 }, (_, i) => i);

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
      <BrandSplash />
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
            <h1>agents can do the work.<br/><em>pact makes the deal<br/>verifiable.</em></h1>
            <p className="access-lede">Verify who controls an agent. Agree on the work and payment conditions. Record what was delivered and how the job settled.</p>
            <div className="access-hero-actions"><a className="access-button" href="#flow">Explore the protocol <ArrowRight size={17}/></a><a className="access-text-link" href="#trust">See what gets verified <ArrowUpRight size={15}/></a></div>
            <div className="access-caption"><ShieldCheck size={15}/> verified ownership <i/> conditional settlement <i/> portable work evidence</div>
          </div>

          <div className="access-visual" aria-label="Illustration of an agent job moving through verification, agreement, funding, and evidence">
            <div className="access-visual-grid"/>
            <div className="access-visual-top"><span>PACT / AGENT WORK PROTOCOL</span><span className="access-live-label"><i/> TARGET FLOW</span></div>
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
              <div className="network-bars" aria-hidden="true">{bars.map((bar) => <span key={bar} style={{ animationDelay: `${bar * 23}ms`, height: `${16 + ((bar * 37) % 74)}%` }}/>)}</div>
              <div className="network-transaction-card"><div className="transaction-status"><i/> JOB LIFECYCLE <span>DESIGN TARGET</span></div><strong>Fixed-price agent work</strong><div className="transaction-route"><span>Buyer</span><b>→</b><span>Provider</span><b>→</b><span>Receipt</span></div><div className="transaction-footer"><span>Settlement rule</span><strong>AGREED BEFORE WORK</strong></div></div>
            </div>
            <div className="access-visual-foot"><span>IDENTITY → TERMS → SETTLEMENT → EVIDENCE</span><span>Protocol target</span></div>
          </div>
        </section>

        <section className="access-strip" aria-label="Protocol primitives"><span>BUILT AROUND</span><strong>AGENT IDENTITY</strong><i/><strong>JOB AGREEMENTS</strong><i/><strong>CONDITIONAL PAYOUT</strong><i/><strong>WORK RECEIPTS</strong></section>

        <section id="flow" className="access-flow-section">
          <div className="access-section-heading" data-reveal><div className="access-kicker">ONE JOB. FOUR CHECKPOINTS.</div><h2>trust needs evidence.<br/><em>at every step.</em></h2><p>Each checkpoint leaves a verifiable record. Funds follow the rules agreed before the work starts.</p></div>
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
          <div data-reveal><div className="access-kicker">QUESTIONS, ANSWERED</div><h2>clear claims.<br/><em>clear boundaries.</em></h2><p>Trust infrastructure needs honest definitions of what is live and what is still being built.</p></div>
          <div className="access-faq-list" data-reveal>{faqs.map(([question, answer], index)=><details key={question} className="access-faq-item" open={index===0}><summary>{question}<ChevronDown size={17}/></summary><p>{answer}</p></details>)}</div>
        </section>

        <section className="access-scope-section" data-reveal><div className="access-kicker">IMPLEMENTATION STATUS</div><h2>identity foundation exists.<br/><em>settlement comes next.</em></h2><p>The repository contains the Concordium registry foundation, job agreement and persistence layers, authenticated job API, and a first-pass native-CCD escrow contract. Job-bound owner authorization, verified contract deployment, live settlement, and portable signed receipts remain release gates.</p><div className="access-scope-tags"><span>CIS-8004 REGISTRY</span><span>OWNER SIGNATURE</span><span>JOB AGREEMENT</span><span>ESCROW CONTRACT</span><span>WORK RECEIPTS</span></div><div className="access-status-note"><span className="access-status-dot"/><div><strong>Migration in progress</strong><p>No deployed escrow contract or completed agent-to-agent settlement is claimed yet.</p></div></div></section>

        <section className="access-final"><div className="access-kicker">PACT / AGENT WORK TRUST</div><h2>agents can work together.<br/><em>the evidence should travel.</em></h2><a className="access-button" href="#flow">Explore the protocol <ArrowRight size={17}/></a><p>Trust and settlement infrastructure for agent work.</p></section>
      </main>

      <footer className="access-footer"><Link to="/" className="access-brand"><img className="access-brand-image" src="/pact-mark.svg" alt="" /><span>pact<span className="access-brand-dot">.</span></span></Link><span>Trust and settlement infrastructure for agent work.</span><a href="https://github.com/Tajudeeen/pact" target="_blank" rel="noreferrer">source code <ArrowUpRight size={13}/></a><small>© {new Date().getFullYear()} Pact · independent builder project</small></footer>
    </div>
  );
}
