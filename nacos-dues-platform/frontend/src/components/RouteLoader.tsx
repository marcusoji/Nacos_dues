import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

const MIN_DELAY_MS = 4000;

/**
 * Delays rendering of routed pages behind a full-screen NACOS-logo loader
 * whenever the route changes. Any click that updates `location.pathname`
 * shows the spinner for a fixed 4-second window before revealing the page.
 */
export function RouteLoader({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const [showLoader, setShowLoader] = useState(true);

  useEffect(() => {
    setShowLoader(true);
    const timer = setTimeout(() => setShowLoader(false), MIN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [location.pathname]);

  if (showLoader) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-ink-900 via-accent-800 to-ink-900 flex flex-col items-center justify-center">
        <div className="relative">
          <div className="absolute inset-0 rounded-full animate-ping bg-accent-400/40" />
          <img
            src="/logos/nacos-logo.jpg"
            alt="Loading NACOS"
            className="h-24 w-24 rounded-full shadow-raised bg-white"
          />
        </div>
        <p className="mt-6 font-display text-white tracking-wide text-lg font-semibold">
          NACOS DUES
        </p>
        <p className="mt-1 text-accent-200 text-sm">Loading page…</p>
      </div>
    );
  }

  return <>{children}</>;
}
