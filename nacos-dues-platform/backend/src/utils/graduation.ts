/**
 * Levels that trigger automatic graduation once dues are paid. The brief's
 * progression is 100 → 200 → 300 → 400 → Graduate, so 400 is the final
 * undergraduate level.
 */
export const GRADUATING_LEVEL = "400";

/** Normalises "400", "400L", "400 Level", " 400 " to "400". */
export function normalizeLevel(level: string | null | undefined): string {
  if (!level) return "";
  const match = /(\d{3})/.exec(level.trim());
  return match ? match[1] : level.trim();
}

export function isGraduatingLevel(level: string | null | undefined): boolean {
  return normalizeLevel(level) === GRADUATING_LEVEL;
}

export type PaymentEligibility =
  | { allowed: true }
  | { allowed: false; reason: "SUSPENDED" | "WITHDRAWN" | "GRADUATED_WITHOUT_EXTENSION" };

/**
 * Payment eligibility is about *status*, not permission: a graduate with no
 * extension is finished, a suspended/withdrawn student is blocked, and a
 * graduate WITH an extension may continue paying (spill-over).
 */
export function evaluatePaymentEligibility(student: {
  status: string;
  hasExtension?: boolean | null;
}): PaymentEligibility {
  if (student.status === "SUSPENDED") return { allowed: false, reason: "SUSPENDED" };
  if (student.status === "WITHDRAWN") return { allowed: false, reason: "WITHDRAWN" };
  if (student.status === "GRADUATED" && !student.hasExtension) {
    return { allowed: false, reason: "GRADUATED_WITHOUT_EXTENSION" };
  }
  return { allowed: true };
}
