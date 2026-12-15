import { describe, expect, it } from "vitest";
import {
  billableStudentScopeWhere,
  duesScopeWhere,
  isBackdatedReceiptYear,
  normalizeScope,
  receiptYearFromSessionName,
  studentScopeWhere,
  transactionScopeWhere,
} from "../../src/utils/scope";

describe("admin data scope", () => {
  it("derives the faculty for a department-scoped admin", () => {
    expect(
      normalizeScope({
        adminScopeType: "DEPARTMENT",
        adminScopeDepartmentId: "dept-1",
        adminScopeDepartmentFacultyId: "fac-1",
      })
    ).toEqual({ scopeType: "DEPARTMENT", departmentId: "dept-1", facultyId: "fac-1" });
  });

  it("falls back to ALL when a scope target is missing", () => {
    expect(normalizeScope({ adminScopeType: "DEPARTMENT" })).toEqual({ scopeType: "ALL" });
    expect(normalizeScope({ adminScopeType: "FACULTY" })).toEqual({ scopeType: "ALL" });
  });

  it("narrows students and transactions to the admin's body", () => {
    expect(studentScopeWhere({ scopeType: "DEPARTMENT", departmentId: "dept-1" })).toEqual({ departmentId: "dept-1" });
    expect(studentScopeWhere({ scopeType: "FACULTY", facultyId: "fac-1" })).toEqual({ facultyId: "fac-1" });
    expect(studentScopeWhere({ scopeType: "ALL" })).toEqual({});
    expect(transactionScopeWhere({ scopeType: "DEPARTMENT", departmentId: "dept-1" })).toEqual({
      student: { departmentId: "dept-1" },
    });
  });

  it("keeps graduates billable in the session they graduated in, and in an extension session", () => {
    const where = billableStudentScopeWhere({ scopeType: "ALL" }, "session-1");
    expect(where.AND).toEqual([
      {},
      {
        OR: [
          { status: "ACTIVE" },
          { status: "GRADUATED", graduationSessionId: "session-1" },
          { status: "GRADUATED", hasExtension: true, extensionSessionId: "session-1" },
        ],
      },
    ]);
  });

  it("shows a faculty admin dues assigned to departments inside that faculty", () => {
    const where = duesScopeWhere({ scopeType: "FACULTY", facultyId: "fac-1" });
    expect(where).toEqual({
      OR: [
        { assignments: { none: {} } },
        {
          assignments: {
            some: {
              OR: [
                { scopeType: "LEVEL" },
                { scopeType: "ALL" },
                { scopeType: "FACULTY", facultyId: "fac-1" },
                { scopeType: "DEPARTMENT", department: { facultyId: "fac-1" } },
              ],
            },
          },
        },
      ],
    });
  });
});

describe("receipt year helpers", () => {
  it("takes the first year of a session name", () => {
    expect(receiptYearFromSessionName("2024/2025")).toBe(2024);
    expect(receiptYearFromSessionName("2024 / 2025")).toBe(2024);
    expect(receiptYearFromSessionName("not-a-session", 2030)).toBe(2030);
  });

  it("flags only earlier years as backdated", () => {
    const now = new Date("2026-01-15T00:00:00.000Z");
    expect(isBackdatedReceiptYear(2025, now)).toBe(true);
    expect(isBackdatedReceiptYear(2026, now)).toBe(false);
    expect(isBackdatedReceiptYear(2027, now)).toBe(false);
  });
});
