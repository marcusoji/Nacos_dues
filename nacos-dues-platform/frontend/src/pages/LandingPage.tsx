import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { ShieldCheck, Zap, ScanLine, ArrowRight, GraduationCap } from "lucide-react";
import { Button } from "../components/ui/Button";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-ink-900 text-white overflow-hidden">
      <header className="relative z-10 max-w-6xl mx-auto px-6 h-20 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-white/10 flex items-center justify-center">
            <GraduationCap className="h-5 w-5" strokeWidth={2.2} />
          </div>
          <span className="font-display font-semibold tracking-tight">NACOS Dues</span>
        </div>
        <div className="flex items-center gap-3">
          <Link to="/login" className="text-sm text-ink-200 hover:text-white transition-colors hidden sm:block">
            Student Login
          </Link>
          <Link to="/admin/login" className="text-sm text-ink-200 hover:text-white transition-colors hidden sm:block">
            Admin
          </Link>
          <Link to="/register">
            <Button size="sm">Get Started</Button>
          </Link>
        </div>
      </header>

      <section className="relative">
        <div className="absolute inset-0 bg-dot-grid bg-dot-grid opacity-40 [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,black,transparent)]" />
        <div className="relative max-w-4xl mx-auto px-6 pt-20 pb-28 text-center">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-200 bg-white/5 border border-white/10 rounded-full px-3 py-1 mb-6">
            <ShieldCheck className="h-3.5 w-3.5 text-seal-300" />
            Secured by Paystack
          </div>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold tracking-tight leading-[1.1]">
            Pay your NACOS dues.
            <br />
            <span className="text-ink-300">Get a receipt you can trust.</span>
          </h1>
          <p className="mt-5 text-ink-300 text-lg max-w-xl mx-auto">
            Verify your identity, pay with card, bank transfer, USSD, or your OPay app, and get an
            instantly verifiable digital receipt — no queues, no cash, no guesswork.
          </p>
          <div className="mt-9 flex flex-col sm:flex-row gap-3 justify-center">
            <Link to="/register" className="w-full sm:w-auto">
              <Button size="lg" className="w-full sm:w-auto">
                Pay My Dues <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/login" className="w-full sm:w-auto">
              <Button size="lg" variant="secondary" className="w-full sm:w-auto !bg-white/5 !border-white/15 !text-white hover:!bg-white/10">
                I already have an account
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <section className="relative bg-surface text-ink-900 rounded-t-[2.5rem]">
        <div className="max-w-5xl mx-auto px-6 py-16 grid sm:grid-cols-3 gap-8">
          <Feature
            icon={<Zap className="h-5 w-5" />}
            title="Instant confirmation"
            description="Your dashboard updates the moment Paystack confirms your payment — not when you refresh and hope."
          />
          <Feature
            icon={<ShieldCheck className="h-5 w-5" />}
            title="Bank-grade verification"
            description="Every payment is verified server-side against Paystack directly. No screenshot can fake it."
          />
          <Feature
            icon={<ScanLine className="h-5 w-5" />}
            title="Verifiable receipts"
            description="Every receipt has a public verification page, so anyone can confirm it's genuine in seconds."
          />
        </div>

        <div className="border-t border-ink-100">
          <div className="max-w-5xl mx-auto px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-ink-400">
            <p>© {new Date().getFullYear()} NACOS. Payments processed securely by Paystack.</p>
            <div className="flex gap-5">
              <Link to="/login" className="hover:text-ink-700">
                Student Login
              </Link>
              <Link to="/admin/login" className="hover:text-ink-700">
                Admin
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Feature({ icon, title, description }: { icon: ReactNode; title: string; description: string }) {
  return (
    <div>
      <div className="h-10 w-10 rounded-lg bg-accent-50 text-accent-600 flex items-center justify-center mb-3">{icon}</div>
      <h3 className="font-display font-semibold text-ink-900">{title}</h3>
      <p className="text-sm text-ink-500 mt-1.5 leading-relaxed">{description}</p>
    </div>
  );
}
