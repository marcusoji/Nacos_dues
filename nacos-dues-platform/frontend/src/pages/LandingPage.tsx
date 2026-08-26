import { Link, useNavigate } from "react-router-dom";
import type { FormEvent } from "react";
import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { BrandMark } from "../components/ui/BrandMark";
import { Button } from "../components/ui/Button";

export default function LandingPage() {
  const navigate = useNavigate();
  const [receiptQuery, setReceiptQuery] = useState("");

  const onVerify = (e: FormEvent) => {
    e.preventDefault();
    const q = receiptQuery.trim();
    if (q) navigate(`/verify/receipt/${encodeURIComponent(q)}`);
  };

  return (
    <div className="min-h-screen bg-ink-900 text-white overflow-hidden">
      <header className="relative z-10 max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
        <BrandMark size="md" onDark />
        <div className="flex items-center gap-3">
          <Link to="/login" className="text-sm text-ink-200 hover:text-white transition-colors hidden sm:block">
            Sign in
          </Link>
          <Link to="/register">
            <Button size="sm">Get Started</Button>
          </Link>
        </div>
      </header>

      <section className="relative">
        <div className="absolute inset-0 bg-dot-grid bg-dot-grid opacity-40 [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,black,transparent)]" />
        <div className="relative max-w-4xl mx-auto px-6 pt-16 pb-24 text-center">
          <p className="text-xs font-semibold tracking-[0.2em] uppercase text-accent-300 mb-5">
            Delta State University · NACOS
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.1]">
            Pay your NACOS dues.
            <br />
            <span className="text-ink-300">Get a receipt you can trust.</span>
          </h1>
          <p className="mt-5 text-ink-300 text-lg max-w-xl mx-auto">
            Online payments, instantly verifiable digital receipts, and full payment history —
            no queues, no cash, no guesswork.
          </p>
          <div className="mt-9 flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/register" className="w-full sm:w-auto">
              <Button size="lg" className="w-full sm:w-auto">
                Pay My Dues <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/login" className="w-full sm:w-auto">
              <Button
                size="lg"
                variant="secondary"
                className="w-full sm:w-auto !bg-white/5 !border-white/15 !text-white hover:!bg-white/10"
              >
                I already have an account
              </Button>
            </Link>
          </div>

          <div className="mt-14 grid grid-cols-3 gap-6 sm:gap-10 max-w-lg mx-auto text-center">
            <Stat figure="3 min" label="to register & pay" />
            <Stat figure="24/7" label="access, even off campus" />
            <Stat figure="0" label="fake receipts possible" />
          </div>
        </div>
      </section>

      <section className="bg-surface text-ink-900 rounded-t-[2.5rem]">
        <div className="max-w-5xl mx-auto px-6 py-16">
          <h2 className="font-display text-2xl font-semibold text-center mb-2 tracking-tight">
            How it works
          </h2>
          <p className="text-center text-ink-400 text-sm mb-12">Done entirely from your phone or laptop.</p>
          <div className="grid sm:grid-cols-3 gap-10">
            <Step
              n={1}
              title="Create your account"
              description="Sign up with your matric number. The platform confirms you're a registered computing student."
            />
            <Step
              n={2}
              title="Pay securely"
              description="Pay with card, bank transfer, or USSD through Paystack. Verified server-side in seconds."
            />
            <Step
              n={3}
              title="Get your receipt"
              description="Download a receipt with a unique, publicly verifiable receipt number — proof anyone can check."
            />
          </div>
        </div>

        <div className="border-t border-ink-100 bg-surface-sunken">
          <div className="max-w-3xl mx-auto px-6 py-14 text-center">
            <h2 className="font-display text-2xl font-semibold tracking-tight mb-2">
              Verify a receipt
            </h2>
            <p className="text-sm text-ink-400 mb-6">
              Anyone can verify a NACOS receipt — no login required.
            </p>
            <form onSubmit={onVerify} className="flex max-w-md mx-auto gap-2">
              <input
                value={receiptQuery}
                onChange={(e) => setReceiptQuery(e.target.value)}
                placeholder="e.g. NCS-2026-000123"
                className="flex-1 rounded-lg border border-ink-200 bg-white px-4 py-3 text-sm focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-100"
              />
              <Button type="submit" className="shrink-0">
                <Search className="h-4 w-4" /> Verify
              </Button>
            </form>
            <p className="mt-3 text-xs text-ink-400">Or share a receipt link like /verify/receipt/NCS-2026-000123</p>
          </div>
        </div>

        <div className="border-t border-ink-100">
          <div className="max-w-5xl mx-auto px-6 py-8 text-center text-sm text-ink-400">
            © {new Date().getFullYear()} NACOS · Delta State University. Payments processed securely by Paystack.
          </div>
        </div>
      </section>
    </div>
  );
}

function Stat({ figure, label }: { figure: string; label: string }) {
  return (
    <div>
      <p className="font-display text-3xl font-semibold text-white">{figure}</p>
      <p className="mt-1 text-xs text-ink-300 leading-snug">{label}</p>
    </div>
  );
}

function Step({ n, title, description }: { n: number; title: string; description: string }) {
  return (
    <div>
      <span className="inline-flex h-8 w-8 rounded-full bg-accent-600 text-white text-sm font-semibold items-center justify-center mb-3">
        {n}
      </span>
      <h3 className="font-display font-semibold text-ink-900">{title}</h3>
      <p className="text-sm text-ink-500 mt-1.5 leading-relaxed">{description}</p>
    </div>
  );
}
