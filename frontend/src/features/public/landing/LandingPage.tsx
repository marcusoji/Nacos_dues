import { Contacts, SiteName } from '../../../lib/SiteInfo';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { currentYear } from '../../../lib/currentYear';

export function LandingPage() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const close = () => {
    if (!open || closing) return;
    setClosing(true);
    window.setTimeout(() => { setOpen(false); setClosing(false); }, 200);
  };
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    const resize = () => { if (window.innerWidth > 768) { setOpen(false); setClosing(false); } };
    window.addEventListener('keydown', escape);
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('keydown', escape); window.removeEventListener('resize', resize); };
  }, [open, closing]);
  return <>
    <header className={`landing-header ${open ? 'nav-open' : ''} ${closing ? 'nav-closing' : ''}`}>
      <nav className="landing-nav">
        <div className="landing-nav-brand"><Link to="/" className="nav-logos" aria-label="NACOS Dues Homepage"><div className="logos"><div><img src="/assets/logos/NACOS-logo.svg" alt="NACOS Logo"/></div><div><img src="/assets/logos/DELSU-logo.svg" alt="DELSU Logo"/></div></div><p>NACOS DUES</p></Link><button type="button" className="mobile-menu-btn" aria-label="Toggle navigation menu" aria-expanded={open} aria-controls="landing-nav-menu" onClick={() => open ? close() : setOpen(true)}><span className="hamburger-line"/><span className="hamburger-line"/><span className="hamburger-line"/></button></div>
        <div className="landing-nav-menu" id="landing-nav-menu"><div className="mobile-nav-header"><Link to="/" className="mobile-nav-logo-link" aria-label="NACOS Dues Homepage"><div className="logos"><div><img src="/assets/logos/NACOS-logo.svg" alt="NACOS Logo"/></div><div><img src="/assets/logos/DELSU-logo.svg" alt="DELSU Logo"/></div></div><p>NACOS DUES</p></Link><button type="button" className="mobile-close-btn" aria-label="Close navigation menu" onClick={close}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></div><div className="nav-links"><a href="#how-it-works" onClick={close}>How It Works</a><a href="#verify-receipt" onClick={close}>Verify A Receipt</a></div><div className="nav-sign-up"><Link to="/create-account" className="nav-get-started" onClick={close}>Get Started</Link><Link to="/log-in" className="nav-log-in" onClick={close}>Log In</Link><Link to="/create-account" className="nav-create-account" onClick={close}>Create Account</Link></div></div>
      </nav>
    </header>
    <main>
      <section className="hero"><div className="hero-intro"><h1>Delta State University · NACOS</h1><div className="hero-sub-intro"><div className="hero-description"><p>Pay your NACOS dues.</p><p>Get a receipt you can trust.</p></div><p className="hero-comment">Online payments, instant receipt verification, and full payment history. All on your phone or laptop.</p></div></div><div className="hero-lower-part"><div className="hero-links"><Link to="/create-account">Get Started →</Link><Link to="/log-in">I already have an account</Link></div><div className="hero-stats"><div className="hero-stat"><p>3 min</p><p>to register and pay</p></div><div className="hero-stat"><p>24/7</p><p>access, on and off campus</p></div><div className="hero-stat"><p>0</p><p>fake receipts possible</p></div></div></div></section>
      <section className="how-it-work" id="how-it-works"><h2>How It Works</h2><div className="how-it-works-steps"><div className="how-it-works-step"><p className="how-it-works-step-num">1</p><div className="how-it-works-step-info"><p>Create your account</p><p>Sign up with your name, department, level and email. 100 level students do not need a matric number yet; you can add it when you reach 200 level.</p></div></div><div className="how-it-works-step"><p className="how-it-works-step-num">2</p><div className="how-it-works-step-info"><p>Pay Securely</p><p>Pay with card, bank transfer, or USSD through Paystack. Verified server-side in seconds.</p></div></div><div className="how-it-works-step"><p className="how-it-works-step-num">3</p><div className="how-it-works-step-info"><p>Get your receipt</p><p>Download a receipt with a unique, publicly verifiable receipt number.</p></div></div></div><div className="how-it-work-btns"><Link to="/create-account">Get Started →</Link><Link to="/log-in">I already have an account</Link></div></section>
      <section className="verify-receipt" id="verify-receipt"><h2>Verify a receipt</h2><p className="verify-receipt-comment">Input the receipt code and click verify</p><form className="verify-receipt-form" onSubmit={(event) => { event.preventDefault(); const code = new FormData(event.currentTarget).get('code'); navigate(`/receipt-verification?from=home&code=${encodeURIComponent(String(code ?? ''))}`); }}><label htmlFor="receipt-code" className="sr-only">Receipt Code</label><input type="text" id="receipt-code" name="code" placeholder="Enter receipt code e.g. NCS-2026-000123" required/><button type="submit">Verify</button></form><p className="share-receipt-link">Or share a receipt link like /v/NCS-2026-000123</p></section>
    </main><footer><p>© {currentYear()} <SiteName /> · Delta State University.<Contacts /> Payments processed securely by Paystack.</p></footer>
  </>;
}
