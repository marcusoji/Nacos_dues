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
  hasExtension?: boolean;
  graduatedAt?: string | null;
  extensionSession?: AcademicSession | null;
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
  isGraduate?: boolean;
  hasExtension?: boolean;
  graduatedAt?: string | null;
  extensionSession?: AcademicSession | null;
  canPay?: boolean;
  paymentBlockedReason?: "SUSPENDED" | "WITHDRAWN" | "GRADUATED_WITHOUT_EXTENSION" | "EXTENSION_SESSION_MISMATCH" | null;
  receipt?: { id: string; receiptNumber: string } | null;
}

export type OfflineClaimStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface OfflineContact {
  bodyType: "DEPARTMENT" | "FACULTY";
  bodyName: string;
  role: string;
  name: string | null;
  whatsapp: string | null;
  instruction: string;
}

export interface OfflineDuesOption {
  id: string;
  title: string;
  amountKobo: string;
  scopeLabel: string;
  alreadyPaid: boolean;
  pendingClaim: boolean;
  claimable: boolean;
  contact: OfflineContact;
}

export interface OfflineSessionOption {
  id: string;
  name: string;
  isCurrent: boolean;
  dues: OfflineDuesOption[];
}

export interface OfflineOptions {
  student: {
    id: string;
    fullName: string;
    matricNumber: string;
    level: string;
    status: string;
    hasExtension: boolean;
    department: string;
    faculty: string;
  };
  sessions: OfflineSessionOption[];
}

export interface OfflinePaymentClaim {
  id: string;
  ticketNumber?: string | null;
  amountKobo: string;
  paymentDate?: string | null;
  bankName?: string | null;
  depositorName?: string | null;
  paymentReference?: string | null;
  notes?: string | null;
  proofUrl?: string | null;
  status: OfflineClaimStatus;
  submittedAt: string;
  reviewedAt?: string | null;
  reviewNotes?: string | null;
  dues: { id: string; title: string; session: { id: string; name: string } };
  contact?: OfflineContact | null;
  student?: { fullName: string; matricNumber: string; department: { name: string }; faculty: { name: string } };
  reviewedBy?: { email: string } | null;
  transaction?: { id: string; reference: string; receipt?: { id: string; receiptNumber: string } | null } | null;
}

export interface GraduateRow {
  id: string;
  matricNumber: string;
  fullName: string;
  level: string;
  status: string;
  graduatedAt?: string | null;
  hasExtension: boolean;
  extensionSession?: { id: string; name: string } | null;
  department: { name: string };
  faculty: { name: string };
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
  receiptYear?: number;
  isBackdated?: boolean;
  issuedBy?: { email: string } | null;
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
