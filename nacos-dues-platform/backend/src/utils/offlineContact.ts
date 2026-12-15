import { env } from "../config/env";

export interface OfflineContactDues {
  contactRole?: string | null;
  contactName?: string | null;
  contactWhatsapp?: string | null;
  assignments: {
    scopeType: "ALL" | "FACULTY" | "DEPARTMENT" | "LEVEL";
    facultyId: string | null;
    departmentId: string | null;
    faculty?: { name: string } | null;
    department?: { name: string } | null;
    level?: string | null;
  }[];
}

export interface OfflineContactStudent {
  departmentId: string;
  facultyId: string;
  department: { name: string };
  faculty: { name: string };
  level?: string;
}

export interface OfflineContact {
  bodyType: "DEPARTMENT" | "FACULTY";
  bodyName: string;
  role: string;
  name: string | null;
  whatsapp: string | null;
  instruction: string;
}

function cleanPhone(value: string | null | undefined): string | null {
  if (!value) return null;
  const digits = value.replace(/[^\d]/g, "");
  return digits.length >= 7 ? digits : null;
}

/**
 * Resolves who a student should send offline evidence to. A department-scoped
 * dues beats a faculty-scoped one; everything else (ALL/LEVEL) falls back to
 * the student's faculty contact. A per-dues contact overrides the defaults.
 */
export function resolveOfflineContact(dues: OfflineContactDues, student: OfflineContactStudent): OfflineContact {
  const departmentAssignment = dues.assignments.find(
    (assignment) => assignment.scopeType === "DEPARTMENT" && assignment.departmentId === student.departmentId
  );
  const facultyAssignment = dues.assignments.find(
    (assignment) => assignment.scopeType === "FACULTY" && assignment.facultyId === student.facultyId
  );

  const bodyType: OfflineContact["bodyType"] = departmentAssignment ? "DEPARTMENT" : "FACULTY";
  const bodyName =
    bodyType === "DEPARTMENT"
      ? departmentAssignment?.department?.name ?? student.department.name
      : facultyAssignment?.faculty?.name ?? student.faculty.name;

  const role =
    dues.contactRole?.trim() ||
    (bodyType === "DEPARTMENT" ? "Departmental Treasurer / Financial Secretary" : "Faculty Treasurer / Financial Secretary");
  const name = dues.contactName?.trim() || null;
  const whatsapp = cleanPhone(dues.contactWhatsapp) ?? cleanPhone(env.OFFLINE_PAYMENT_WHATSAPP);

  return {
    bodyType,
    bodyName,
    role,
    name,
    whatsapp,
    instruction: `Contact the ${role}${name ? ` (${name})` : ""} of ${bodyName} on WhatsApp and send your evidence of payment.`,
  };
}
