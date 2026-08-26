import { Link } from "react-router-dom";
import { ShieldCheck, ShieldOff, Info } from "lucide-react";
import { Card, CardHeader, CardTitle, CardDescription } from "../../components/ui/Card";
import { Button } from "../../components/ui/Button";
import { useAuth } from "../../contexts/AuthContext";

export default function SettingsPage() {
  const { user } = useAuth();

  return (
    <div className="space-y-6 max-w-xl">
      <div>
        <h1 className="font-display text-2xl font-semibold text-ink-900">Settings</h1>
        <p className="text-sm text-ink-500 mt-1">Your account security and system configuration.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Two-Factor Authentication</CardTitle>
          <CardDescription>Strongly recommended for all administrator accounts, required for Super Admins.</CardDescription>
        </CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {user?.mfaEnabled ? (
              <>
                <ShieldCheck className="h-5 w-5 text-success-600" />
                <span className="text-sm text-ink-700">Enabled</span>
              </>
            ) : (
              <>
                <ShieldOff className="h-5 w-5 text-warn-500" />
                <span className="text-sm text-ink-700">Not enabled</span>
              </>
            )}
          </div>
          <Link to="/settings/mfa">
            <Button variant="secondary" size="sm">
              {user?.mfaEnabled ? "Manage" : "Set Up"}
            </Button>
          </Link>
        </div>
      </Card>

      <Card className="bg-ink-50 border-ink-100">
        <div className="flex items-start gap-3">
          <Info className="h-4.5 w-4.5 text-ink-400 shrink-0 mt-0.5" />
          <div className="text-sm text-ink-500">
            <p className="font-medium text-ink-700 mb-1">Organization settings</p>
            <p>
              Organization name, receipt prefix, default currency, and enabled payment channels are configured via environment
              variables and the <code className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-ink-200">payment_method_configs</code> /{" "}
              <code className="font-mono text-xs bg-white px-1.5 py-0.5 rounded border border-ink-200">system_settings</code> tables. A
              dedicated UI for editing these directly is on the roadmap — see PROGRESS.md.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
