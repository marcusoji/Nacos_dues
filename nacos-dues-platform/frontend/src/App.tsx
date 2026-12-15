import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { RouteLoader } from "./components/RouteLoader";
import { PrototypeToggle } from "./components/PrototypeToggle";
import { RequireStudent, RequireAdmin, RequirePermission } from "./components/ProtectedRoute";
import { StudentLayout } from "./components/layout/StudentLayout";
import { AdminLayout } from "./components/layout/AdminLayout";
import { FullPageSpinner } from "./components/ui/Spinner";
import { PERMISSIONS } from "./constants/permissions";

// Lazy-loaded so the initial bundle a student downloads on a slow campus
// connection doesn't include the entire admin console.
const LandingPage = lazy(() => import("./pages/LandingPage"));
const LoginPage = lazy(() => import("./pages/auth/LoginPage"));
const RegisterPage = lazy(() => import("./pages/auth/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("./pages/auth/ForgotPasswordPage"));
const AdminLoginPage = lazy(() => import("./pages/auth/AdminLoginPage"));
const ReceiptVerifyPage = lazy(() => import("./pages/public/ReceiptVerifyPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));

const DashboardPage = lazy(() => import("./pages/student/DashboardPage"));
const PaymentCallbackPage = lazy(() => import("./pages/student/PaymentCallbackPage"));
const PaymentHistoryPage = lazy(() => import("./pages/student/PaymentHistoryPage"));
const ReceiptPage = lazy(() => import("./pages/student/ReceiptPage"));
const MfaSetupPage = lazy(() => import("./pages/student/MfaSetupPage"));
const OfflinePaymentPage = lazy(() => import("./pages/student/OfflinePaymentPage"));

const AdminDashboardPage = lazy(() => import("./pages/admin/AdminDashboardPage"));
const StudentsPage = lazy(() => import("./pages/admin/StudentsPage"));
const StudentImportPage = lazy(() => import("./pages/admin/StudentImportPage"));
const DuesManagementPage = lazy(() => import("./pages/admin/DuesManagementPage"));
const TransactionsPage = lazy(() => import("./pages/admin/TransactionsPage"));
const TransactionDetailPage = lazy(() => import("./pages/admin/TransactionDetailPage"));
const ReconciliationPage = lazy(() => import("./pages/admin/ReconciliationPage"));
const OfflinePaymentsPage = lazy(() => import("./pages/admin/OfflinePaymentsPage"));
const GraduatesPage = lazy(() => import("./pages/admin/GraduatesPage"));
const ReceiptIssuancePage = lazy(() => import("./pages/admin/ReceiptIssuancePage"));
const StatementPage = lazy(() => import("./pages/admin/StatementPage"));
const ReportsPage = lazy(() => import("./pages/admin/ReportsPage"));
const AuditLogsPage = lazy(() => import("./pages/admin/AuditLogsPage"));
const SecurityEventsPage = lazy(() => import("./pages/admin/SecurityEventsPage"));
const AdminManagementPage = lazy(() => import("./pages/admin/AdminManagementPage"));
const SettingsPage = lazy(() => import("./pages/admin/SettingsPage"));

export default function App() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <RouteLoader>
        <Routes>
        {/* Public */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route path="/verify/receipt/:receiptNumber" element={<ReceiptVerifyPage />} />

        {/* Student area */}
        <Route element={<RequireStudent />}>
          <Route element={<StudentLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/payment/callback" element={<PaymentCallbackPage />} />
            <Route path="/history" element={<PaymentHistoryPage />} />
            <Route path="/receipts/:id" element={<ReceiptPage />} />
            <Route path="/offline-payment" element={<OfflinePaymentPage />} />
            <Route path="/settings/mfa" element={<MfaSetupPage />} />
          </Route>
        </Route>

        {/* Admin area */}
        <Route element={<RequireAdmin />}>
          <Route element={<AdminLayout />}>
            <Route path="/admin" element={<AdminDashboardPage />} />

            <Route element={<RequirePermission permission={PERMISSIONS.STUDENTS_VIEW} />}>
              <Route path="/admin/students" element={<StudentsPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.STUDENTS_IMPORT} />}>
              <Route path="/admin/students/import" element={<StudentImportPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.DUES_VIEW} />}>
              <Route path="/admin/dues" element={<DuesManagementPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.TRANSACTIONS_VIEW} />}>
              <Route path="/admin/transactions" element={<TransactionsPage />} />
              <Route path="/admin/transactions/:id" element={<TransactionDetailPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.TRANSACTIONS_RECONCILE} />}>
              <Route path="/admin/reconciliation" element={<ReconciliationPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.REPORTS_VIEW} />}>
              <Route path="/admin/reports" element={<ReportsPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.OFFLINE_PAYMENTS_VIEW} />}>
              <Route path="/admin/offline-payments" element={<OfflinePaymentsPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.GRADUATES_VIEW} />}>
              <Route path="/admin/graduates" element={<GraduatesPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.RECEIPTS_ISSUE} />}>
              <Route path="/admin/receipts" element={<ReceiptIssuancePage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.STATEMENTS_VIEW} />}>
              <Route path="/admin/statement" element={<StatementPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.AUDIT_VIEW} />}>
              <Route path="/admin/audit-logs" element={<AuditLogsPage />} />
            </Route>
            <Route element={<RequirePermission permission={PERMISSIONS.SECURITY_VIEW} />}>
              <Route path="/admin/security" element={<SecurityEventsPage />} />
            </Route>

            <Route path="/admin/admins" element={<AdminManagementPage />} />
            <Route path="/admin/settings" element={<SettingsPage />} />
          </Route>
        </Route>

        <Route path="/404" element={<NotFoundPage />} />
        <Route path="*" element={<Navigate to="/404" replace />} />
        </Routes>
      </RouteLoader>
      <PrototypeToggle />
    </Suspense>
  );
}
