// Mirrors backend/src/types + Prisma enums. Kept as a small hand-maintained
// file rather than a generated one for this build — see PROGRESS.md for the
// note on wiring up `prisma-zod-generator` or tRPC-style end-to-end types as
// a near-term improvement so these two never drift silently.

export type TransactionStatus =
  | "INITIATED"
  | "PENDING"
  | "PROCESSING"
  | "SUCCESS"
  | "FAILED"
  | "ABANDONED"
  | "REVERSED"
  | "REFUNDED"
  | "CANCELLED";

export type PaymentChannel = "CARD" | "BANK" | "BANK_TRANSFER" | "USSD" | "QR" | "MOBILE_MONEY" | "APPLE_PAY" | "EFT" | "OTHER";

export interface Student {
  id: string;
  matricNumber: string;
  fullName: string;
  level: string;
  status: string;
  department: { id: string; name: string; code: string };
  faculty: { id: string; name: string; code: string };
  user?: { email: string; phone?: string | null; mfaEnabled: boolean };
}

export interface AcademicSession {
  id: string;
  name: string;
  isCurrent: boolean;
  startDate: string;
  endDate: string;
}

export interface Dues {
  id: string;
  title: string;
  description?: string | null;
  amountKobo: string;
  currency: string;
  session: AcademicSession;
}

export interface Transaction {
  id: string;
  reference: string;
  status: TransactionStatus;
  channel: PaymentChannel | null;
  amountKobo: string;
  currency: string;
  authorizationUrl?: string | null;
  paidAt?: string | null;
  createdAt: string;
  dues?: { title: string };
  receipt?: { id: string; receiptNumber: string } | null;
}

export interface DashboardSummary {
  student: Student;
  currentSession: AcademicSession | null;
  dues: Dues | null;
  latestTransaction: Transaction | null;
  recentTransactions?: Transaction[];
  isPaid: boolean;
  receipt?: { id: string; receiptNumber: string } | null;
}

export interface Receipt {
  id: string;
  receiptNumber: string;
  amountKobo: string;
  issuedAt: string;
  revokedAt?: string | null;
  dues: { title: string; session: { name: string } };
  transaction?: { channel: string | null; paidAt: string | null; reference: string };
  student?: { fullName: string; matricNumber: string; department: { name: string }; faculty: { name: string } };
}

export interface PublicReceiptVerification {
  found: boolean;
  receiptNumber?: string;
  studentName?: string;
  matricNumber?: string;
  duesTitle?: string;
  session?: string;
  amountKobo?: string;
  currency?: string;
  paymentDate?: string | null;
  paymentMethod?: PaymentChannel | null;
  status?: "VERIFIED" | "REVOKED";
  issuedAt?: string;
}

export function koboToNaira(kobo: string | number): number {
  return Number(kobo) / 100;
}

export function formatNaira(kobo: string | number): string {
  return `₦${koboToNaira(kobo).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
