// Mock fixture data served when prototype mode is enabled. Matches the exact
// response shapes each page consumes. REMOVE with the prototype toggle before
// final deployment.
import { getPrototypeRole } from "./prototype";

interface MockHit {
  data: unknown;
}

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const iso = (offsetDays: number) => new Date(now + offsetDays * DAY).toISOString();

const faculty = { id: "fac-foc", name: "Faculty of Computing", code: "FOC" };
const depCS = { id: "dep-cs", name: "Computer Science", code: "CS" };
const depMath = { id: "dep-mth", name: "Mathematics", code: "MTH" };
const depPhy = { id: "dep-phy", name: "Physics", code: "PHY" };

const session = {
  id: "ses-2025",
  name: "2024/2025",
  isCurrent: true,
  startDate: iso(-200),
  endDate: iso(300),
};

const duesItems = [
  {
    id: "dues-1",
    title: "NACOS Membership Dues",
    description: "Compulsory association dues",
    amountKobo: "150000",
    currency: "NGN",
    session,
    contactRole: "Treasurer / Financial Secretary",
    contactName: "Faculty Finance Officer",
    contactWhatsapp: "2348000000000",
  },
  { id: "dues-2", title: "Freshers Orientation Pack", description: "Optional orientation materials", amountKobo: "50000", currency: "NGN", session },
];

const students = [
  { id: "stu-1", matricNumber: "DCS/22/0417", fullName: "Ada Okafor", level: "100L", status: "ACTIVE", department: { name: depCS.name }, faculty: { name: "Faculty of Computing" }, user: { email: "ada.okafor@students.delsu.edu.ng", status: "ACTIVE" } },
  { id: "stu-2", matricNumber: "DCS/22/0381", fullName: "Musa Danladi", level: "200L", status: "ACTIVE", department: { name: depCS.name }, faculty: { name: "Faculty of Computing" }, user: { email: "m.danladi@students.delsu.edu.ng", status: "ACTIVE" } },
  { id: "stu-3", matricNumber: "DCS/23/0052", fullName: "Blessing Eze", level: "200L", status: "ACTIVE", department: { name: depMath.name }, faculty: { name: "Faculty of Computing" }, user: null },
  { id: "stu-4", matricNumber: "DCS/24/1103", fullName: "Tunde Adewale", level: "100L", status: "ACTIVE", department: { name: depPhy.name }, faculty: { name: "Faculty of Computing" }, user: { email: "t.adewale@students.delsu.edu.ng", status: "SUSPENDED" } },
  { id: "stu-5", matricNumber: "DCS/23/0190", fullName: "Sarah Obioma", level: "300L", status: "ACTIVE", department: { name: depCS.name }, faculty: { name: "Faculty of Computing" }, user: { email: "s.obioma@students.delsu.edu.ng", status: "ACTIVE" } },
  { id: "stu-6", matricNumber: "DCS/22/0750", fullName: "Ibrahim Nafiu", level: "300L", status: "ACTIVE", department: { name: depCS.name }, faculty: { name: "Faculty of Computing" }, user: null },
] as const;

const ada = students[0];

const transactions = [
  {
    id: "tx-001",
    reference: "NCS-TX-8X2KQAP",
    status: "SUCCESS",
    channel: "CARD",
    amountKobo: "150000",
    currency: "NGN",
    authorizationUrl: null,
    paidAt: iso(-4),
    createdAt: iso(-4),
    dues: { title: duesItems[0].title },
    receipt: { id: "rcpt-1", receiptNumber: "NCS-2425-000184" },
    student: { fullName: ada.fullName, matricNumber: ada.matricNumber, department: { name: depCS.name } },
  },
  {
    id: "tx-002",
    reference: "NCS-TX-9M4KBRA",
    status: "PENDING",
    channel: "BANK_TRANSFER",
    amountKobo: "150000",
    currency: "NGN",
    authorizationUrl: "https://paystack.com/demo/pay",
    paidAt: null,
    createdAt: iso(-1),
    dues: { title: duesItems[0].title },
    receipt: null,
    student: { fullName: "Musa Danladi", matricNumber: "DCS/22/0381", department: { name: depCS.name } },
  },
  {
    id: "tx-003",
    reference: "NCS-TX-2T7JHCV",
    status: "FAILED",
    channel: "CARD",
    amountKobo: "150000",
    currency: "NGN",
    authorizationUrl: null,
    paidAt: null,
    createdAt: iso(-2),
    dues: { title: duesItems[0].title },
    receipt: null,
    student: { fullName: "Blessing Eze", matricNumber: "DCS/23/0052", department: { name: depMath.name } },
  },
  {
    id: "tx-004",
    reference: "NCS-TX-QWE8PMA",
    status: "SUCCESS",
    channel: "USSD",
    amountKobo: "150000",
    currency: "NGN",
    authorizationUrl: null,
    paidAt: iso(-20),
    createdAt: iso(-20),
    dues: { title: duesItems[0].title },
    receipt: { id: "rcpt-2", receiptNumber: "NCS-2425-000101" },
    student: { fullName: "Tunde Adewale", matricNumber: "DCS/24/1103", department: { name: depPhy.name } },
  },
] as const;

type ReceiptIterator = (typeof transactions)[number];

const receipts = {
  "rcpt-1": makeReceipt(receiptsPlaceholder("rcpt-1", "NCS-2425-000184", transactions[0])),
  "rcpt-2": makeReceipt(receiptsPlaceholder("rcpt-2", "NCS-2425-000101", transactions[3])),
};

interface ReceiptBase {
  id: string;
  receiptNumber: string;
  tx: ReceiptIterator;
}

function receiptsPlaceholder(id: string, receiptNumber: string, tx: ReceiptIterator): ReceiptBase {
  return { id, receiptNumber, tx };
}

function makeReceipt(b: ReceiptBase) {
  return {
    id: b.id,
    receiptNumber: b.receiptNumber,
    amountKobo: b.tx.amountKobo,
    issuedAt: b.tx.paidAt,
    revokedAt: null,
    dues: { title: b.tx.dues.title, session: { name: session.name } },
    transaction: { channel: b.tx.channel, paidAt: b.tx.paidAt, reference: b.tx.reference },
    student: { fullName: ada.fullName, matricNumber: ada.matricNumber, department: { name: depCS.name }, faculty: { name: faculty.name } },
  };
}

const dashboardSummary = {
  student: {
    id: ada.id,
    matricNumber: ada.matricNumber,
    fullName: ada.fullName,
    level: ada.level,
    status: ada.status,
    department: { id: depCS.id, name: depCS.name, code: depCS.code },
    faculty: { id: faculty.id, name: faculty.name, code: faculty.code },
    user: { email: "ada.okafor@students.delsu.edu.ng", phone: "+2348100000000", mfaEnabled: false },
  },
  currentSession: session,
  dues: duesItems[0],
  latestTransaction: transactions[0],
  recentTransactions: transactions.slice(0, 2),
  isPaid: true,
  isGraduate: false,
  hasExtension: false,
  graduatedAt: null,
  extensionSession: null,
  canPay: true,
  paymentBlockedReason: null,
  receipt: { id: "rcpt-1", receiptNumber: "NCS-2425-000184" },
};

const facultyContact = {
  bodyType: "FACULTY" as const,
  bodyName: faculty.name,
  role: "Treasurer / Financial Secretary",
  name: "Faculty Finance Officer",
  whatsapp: "2348000000000",
  instruction: `Contact the Treasurer / Financial Secretary of ${faculty.name} on WhatsApp and send your evidence of payment.`,
};

const departmentContact = {
  bodyType: "DEPARTMENT" as const,
  bodyName: depCS.name,
  role: "Departmental Treasurer / Financial Secretary",
  name: "Departmental Finance Officer",
  whatsapp: "2348000000001",
  instruction: `Contact the Departmental Treasurer / Financial Secretary of ${depCS.name} on WhatsApp and send your evidence of payment.`,
};

const offlineClaims = [
  {
    id: "claim-1",
    ticketNumber: "NACOS-OFF-1A2B3C4D",
    amountKobo: "150000",
    paymentDate: null,
    bankName: null,
    depositorName: null,
    paymentReference: null,
    notes: null,
    proofUrl: null,
    status: "PENDING",
    submittedAt: iso(-2),
    reviewedAt: null,
    reviewNotes: null,
    dues: { id: "dues-1", title: "NACOS Membership Dues", session },
    contact: departmentContact,
    student: { fullName: "Blessing Eze", matricNumber: "DCS/23/0052", department: { name: depMath.name }, faculty: { name: faculty.name } },
    reviewedBy: null,
    transaction: null,
  },
  {
    id: "claim-2",
    ticketNumber: "NACOS-OFF-5E6F7A8B",
    amountKobo: "150000",
    paymentDate: iso(-9),
    bankName: null,
    depositorName: null,
    paymentReference: null,
    notes: "Paid at the bursary",
    proofUrl: null,
    status: "APPROVED",
    submittedAt: iso(-8),
    reviewedAt: iso(-7),
    reviewNotes: "Confirmed on statement",
    dues: { id: "dues-1", title: "NACOS Membership Dues", session },
    contact: departmentContact,
    student: { fullName: "Musa Danladi", matricNumber: "DCS/22/0381", department: { name: depCS.name }, faculty: { name: faculty.name } },
    reviewedBy: { email: "finance@nacos.delsu.edu.ng" },
    transaction: { id: "tx-002", reference: "NCS-TX-9M4KBRA", receipt: { id: "rcpt-3", receiptNumber: "NCS-2425-000190" } },
  },
] as const;

const offlineOptions = {
  student: {
    id: ada.id,
    fullName: ada.fullName,
    matricNumber: ada.matricNumber,
    level: ada.level,
    status: ada.status,
    hasExtension: false,
    department: depCS.name,
    faculty: faculty.name,
  },
  sessions: [
    {
      id: session.id,
      name: session.name,
      isCurrent: true,
      dues: [
        {
          id: duesItems[0].id,
          title: duesItems[0].title,
          amountKobo: duesItems[0].amountKobo,
          scopeLabel: "All students",
          alreadyPaid: false,
          pendingClaim: false,
          claimable: true,
          contact: facultyContact,
        },
      ],
    },
  ],
};

const graduates = [
  {
    id: "grad-1",
    matricNumber: "DCS/21/0007",
    fullName: "Chidi Nwosu",
    level: "400L",
    status: "GRADUATED",
    graduatedAt: iso(-30),
    hasExtension: false,
    extensionSession: null,
    department: { name: depCS.name },
    faculty: { name: faculty.name },
  },
  {
    id: "grad-2",
    matricNumber: "DCS/20/0142",
    fullName: "Halima Bello",
    level: "400L",
    status: "GRADUATED",
    graduatedAt: iso(-400),
    hasExtension: true,
    extensionSession: { id: "ses-2025", name: session.name },
    department: { name: depCS.name },
    faculty: { name: faculty.name },
  },
] as const;

const statement = {
  session,
  scope: "ALL",
  totalStudents: 420,
  totalExpectedKobo: "63000000",
  totalCollectedKobo: "57000000",
  outstandingKobo: "6000000",
  onlineCollectedKobo: "51000000",
  offlineCollectedKobo: "6000000",
  departments: [
    { departmentId: depCS.id, department: depCS.name, faculty: faculty.name, students: 220, expectedKobo: "33000000", collectedKobo: "27900000", outstandingKobo: "5100000" },
    { departmentId: depMath.id, department: depMath.name, faculty: faculty.name, students: 113, expectedKobo: "16950000", collectedKobo: "15150000", outstandingKobo: "1800000" },
    { departmentId: depPhy.id, department: depPhy.name, faculty: faculty.name, students: 87, expectedKobo: "13050000", collectedKobo: "11700000", outstandingKobo: "1350000" },
  ],
};

const pendingReceipts = transactions
  .filter((t) => t.status === "SUCCESS" && !t.receipt)
  .map((t) => ({ ...t, provider: "PAYSTACK" }));

const issuedReceipts = transactions
  .filter((t) => t.receipt)
  .map((t) => ({
    id: t.receipt!.id,
    receiptNumber: t.receipt!.receiptNumber,
    amountKobo: t.amountKobo,
    issuedAt: t.paidAt,
    receiptYear: 2024,
    isBackdated: false,
    student: { fullName: t.student.fullName, matricNumber: t.student.matricNumber },
    dues: { title: t.dues.title, session: { name: session.name } },
    issuedBy: null,
  }));

const audits = [
  { id: "aud-1", action: "payment.success", entityType: "transaction", entityId: "tx-001", reason: "Paystack webhook", ipAddress: "52.31.220.12", createdAt: iso(-4), actor: null, actorRole: null },
  { id: "aud-2", action: "auth.login", entityType: "user", entityId: "stu-1", reason: null, ipAddress: "197.210.44.55", createdAt: iso(-3), actor: { email: "ada.okafor@students.delsu.edu.ng" }, actorRole: "STUDENT" },
  { id: "aud-3", action: "dues.create", entityType: "dues", entityId: "dues-1", reason: null, ipAddress: "105.112.8.10", createdAt: iso(-60), actor: { email: "admin@nacos.delsu.edu.ng" }, actorRole: "SUPER_ADMIN" },
] as const;

const securityEvents = [
  { id: "sec-1", eventType: "FAILED_LOGIN", severity: "LOW", ipAddress: "197.210.44.55", resolved: false, createdAt: iso(-2), details: null },
  { id: "sec-2", eventType: "BULK_IMPORT_FAILED_ROWS", severity: "MEDIUM", ipAddress: "105.112.8.10", resolved: true, createdAt: iso(-15), details: { rows: [12, 18] } },
] as const;

const admins = [
  { id: "adm-1", email: "admin@nacos.delsu.edu.ng", status: "ACTIVE", role: "SUPER_ADMIN", mfaEnabled: true, lastLoginAt: iso(-1) },
  { id: "adm-2", email: "finance@nacos.delsu.edu.ng", status: "ACTIVE", role: "ADMIN", mfaEnabled: false, lastLoginAt: iso(-3) },
  { id: "adm-3", email: "coordinator@nacos.delsu.edu.ng", status: "SUSPENDED", role: "ADMIN", mfaEnabled: false, lastLoginAt: null },
] as const;

const paidUnpaid = [
  { matricNumber: "DCS/22/0417", fullName: "Ada Okafor", department: depCS.name, faculty: faculty.name, level: "100L", status: "PAID" },
  { matricNumber: "DCS/22/0381", fullName: "Musa Danladi", department: depCS.name, faculty: faculty.name, level: "200L", status: "PAID" },
  { matricNumber: "DCS/23/0052", fullName: "Blessing Eze", department: depMath.name, faculty: faculty.name, level: "200L", status: "UNPAID" },
  { matricNumber: "DCS/24/1103", fullName: "Tunde Adewale", department: depPhy.name, faculty: faculty.name, level: "100L", status: "UNPAID" },
  { matricNumber: "DCS/23/0190", fullName: "Sarah Obioma", department: depCS.name, faculty: faculty.name, level: "300L", status: "PAID" },
] as const;

const trend = Array.from({ length: 14 }, (_, i) => {
  const d = new Date(now - (13 - i) * DAY);
  const count = 2 + ((i * 7) % 9);
  return { date: d.toISOString().slice(0, 10), count, totalKobo: String(count * 150000) };
});

const adminStats = {
  session: { id: session.id, name: session.name },
  totalStudents: 420,
  paidStudents: 380,
  unpaidStudents: 40,
  pendingPayments: 12,
  totalCollectedKobo: "57000000",
  totalExpectedKobo: "63000000",
  collectionPercentage: 90.4,
};

const channels = [
  { channel: "CARD", count: 220 },
  { channel: "BANK_TRANSFER", count: 135 },
  { channel: "USSD", count: 25 },
];

const departments = [
  { department: depCS.name, studentCount: 220, paidCount: 186 },
  { department: depMath.name, studentCount: 113, paidCount: 101 },
  { department: depPhy.name, studentCount: 87, paidCount: 78 },
];

export interface RoutePattern {
  method: string;
  match: (path: string) => boolean;
  build: (path: string) => unknown;
}

const routes: RoutePattern[] = [
  { method: "GET", match: (p) => p === "/students/me/dashboard", build: () => dashboardSummary },
  { method: "GET", match: (p) => p === "/offline-payments/options", build: () => offlineOptions },
  {
    method: "POST",
    match: (p) => p === "/offline-payments",
    build: () => ({
      claim: {
        ...offlineClaims[0],
        id: "claim-demo",
        ticketNumber: "NACOS-OFF-DEMO1234",
        status: "PENDING",
        submittedAt: new Date().toISOString(),
      },
      contact: facultyContact,
    }),
  },
  { method: "GET", match: (p) => p === "/offline-payments/me", build: () => ({ claims: offlineClaims }) },
  { method: "GET", match: (p) => p === "/offline-payments/admin", build: () => ({ items: offlineClaims, total: offlineClaims.length, page: 1, totalPages: 1 }) },
  { method: "GET", match: (p) => p === "/students/graduates", build: () => ({ items: graduates, total: graduates.length, page: 1, totalPages: 1 }) },
  { method: "GET", match: (p) => p === "/admin/statement", build: () => statement },
  { method: "GET", match: (p) => p === "/receipts/admin/pending", build: () => ({ items: pendingReceipts, total: pendingReceipts.length, page: 1, totalPages: 1 }) },
  { method: "GET", match: (p) => p === "/receipts/admin/issued", build: () => ({ items: issuedReceipts, total: issuedReceipts.length, page: 1, totalPages: 1 }) },
  {
    method: "GET",
    match: (p) => p === "/students/me/history",
    build: () => ({ items: transactions, total: transactions.length, page: 1, pageSize: 15, totalPages: 1 }),
  },
  {
    method: "GET",
    match: (p) => p.startsWith("/receipts/"),
    build: (p) => ({ receipt: receipts[p.split("/")[2] as keyof typeof receipts] ?? receipts["rcpt-1"] }),
  },
  { method: "GET", match: (p) => p === "/students", build: () => ({ items: students, total: students.length, page: 1, totalPages: 1 }) },
  { method: "GET", match: (p) => p === "/dues", build: () => ({ dues: duesItems }) },
  {
    method: "GET",
    match: (p) => p === "/dues/sessions",
    build: () => ({ sessions: [session, { ...session, id: "ses-2024", name: "2023/2024", isCurrent: false }] }),
  },
  { method: "GET", match: (p) => p === "/dues/faculties", build: () => ({ faculties: [faculty, { id: "fac-art", name: "Faculty of Arts", code: "ART" }] }) },
  { method: "GET", match: (p) => p === "/admin/stats", build: () => adminStats },
  { method: "GET", match: (p) => p === "/admin/stats/payments-over-time", build: () => ({ data: trend }) },
  { method: "GET", match: (p) => p === "/admin/stats/department-breakdown", build: () => ({ data: departments }) },
  { method: "GET", match: (p) => p === "/admin/stats/channel-breakdown", build: () => ({ data: channels }) },
  {
    method: "GET",
    match: (p) => p === "/payments/admin/transactions",
    build: () => ({ items: transactions, total: transactions.length, page: 1, totalPages: 1 }),
  },
  {
    method: "GET",
    match: (p) => p.startsWith("/payments/admin/transactions/"),
    build: (p) => {
      const id = p.split("/")[3];
      const tx = transactions.find((t) => t.id === id) ?? transactions[0];
      return {
        transaction: {
          id: tx.id,
          reference: tx.reference,
          status: tx.status,
          amountKobo: tx.amountKobo,
          channel: tx.channel,
          paystackReference: "ps_demo_8842",
          gatewayResponse: tx.status === "SUCCESS" ? "Payment successful" : tx.status,
          paidAt: tx.paidAt,
          createdAt: tx.createdAt,
          correctionReason: null,
          student: tx.student,
          dues: { title: tx.dues.title },
          receipt: tx.receipt,
          events: [
            { id: `${tx.id}-e1`, eventType: "INITIATED", fromStatus: null, toStatus: "PENDING", createdAt: tx.createdAt, payload: null },
            { id: `${tx.id}-e2`, eventType: "STATUS_CHANGE", fromStatus: "PENDING", toStatus: tx.status, createdAt: tx.paidAt ?? tx.createdAt, payload: null },
          ],
        },
      };
    },
  },
  { method: "GET", match: (p) => p === "/admin/audit-logs", build: () => ({ items: audits, total: audits.length, page: 1, totalPages: 1 }) },
  { method: "GET", match: (p) => p === "/admin/security-events", build: () => ({ items: securityEvents, total: securityEvents.length, page: 1, totalPages: 1 }) },
  {
    method: "GET",
    match: (p) => p === "/admin/admins",
    build: () => ({
      admins: admins.map((a, i) => ({
        ...a,
        adminScopeType: i === 1 ? "DEPARTMENT" : "ALL",
        adminScopeDepartment: i === 1 ? depCS : null,
        adminScopeFaculty: i === 1 ? faculty : null,
        directPermissions: i === 1 ? ["receipts:issue"] : [],
      })),
    }),
  },
  { method: "GET", match: (p) => p === "/reports/paid-unpaid", build: () => ({ data: paidUnpaid }) },
  {
    method: "GET",
    match: (p) => p.startsWith("/verify/receipt/"),
    build: () => ({
      found: true,
      receiptNumber: "NCS-2425-000184",
      studentName: ada.fullName,
      matricNumber: ada.matricNumber,
      duesTitle: duesItems[0].title,
      session: session.name,
      amountKobo: "150000",
      currency: "NGN",
      paymentDate: transactions[0].paidAt,
      paymentMethod: "CARD",
      status: "VERIFIED",
    }),
  },
];

/**
 * If prototype mode is active, resolve a canned fixture for the request.
 * Returns null when no fixture matches (falls through to the real backend).
 */
export function resolvePrototypeMock(method: string | undefined, url: string | undefined): MockHit | null {
  if (!getPrototypeRole() || !url) return null;

  const cleaned = url.startsWith("http") ? new URL(url).pathname : url;
  const path = cleaned.startsWith("/api") ? cleaned.slice(4) : cleaned;
  const upperMethod = (method ?? "GET").toUpperCase();

  for (const r of routes) {
    if (r.method === upperMethod && r.match(path)) {
      return { data: r.build(path) };
    }
  }

  // Mutations return a generic success in prototype mode; click-through works.
  if (upperMethod !== "GET") {
    return { data: { message: "ok" } };
  }
  return null;
}
