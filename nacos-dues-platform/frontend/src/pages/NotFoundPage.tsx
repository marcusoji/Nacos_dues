import { Link } from "react-router-dom";
import { Button } from "../components/ui/Button";

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-surface flex flex-col items-center justify-center text-center p-6">
      <p className="font-mono text-accent-500 text-sm mb-2">404</p>
      <h1 className="font-display text-2xl font-semibold text-ink-900">Page not found</h1>
      <p className="text-sm text-ink-500 mt-2 max-w-sm">The page you're looking for doesn't exist or may have moved.</p>
      <Link to="/" className="mt-6">
        <Button>Go home</Button>
      </Link>
    </div>
  );
}
