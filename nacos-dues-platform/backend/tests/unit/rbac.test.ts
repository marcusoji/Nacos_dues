import { describe, it, expect, beforeAll } from "vitest";

let PERMISSIONS: typeof import("../../src/constants/permissions").PERMISSIONS;
let ROLES: typeof import("../../src/constants/permissions").ROLES;
let ROLE_PERMISSIONS: typeof import("../../src/constants/permissions").ROLE_PERMISSIONS;

beforeAll(async () => {
  ({ PERMISSIONS, ROLES, ROLE_PERMISSIONS } = await import("../../src/constants/permissions"));
});

describe("RBAC permission catalog", () => {
  it("gives STUDENT zero admin-gated permissions", () => {
    // Students access their own data through dedicated, ownership-scoped
    // routes (requireStudent), never through permission-gated admin routes.
    expect(ROLE_PERMISSIONS.STUDENT).toEqual([]);
  });

  it("gives SUPER_ADMIN every permission that exists, with no drift", () => {
    const all = Object.values(PERMISSIONS);
    expect(new Set(ROLE_PERMISSIONS.SUPER_ADMIN)).toEqual(new Set(all));
  });

  it("does not give FINANCE_OFFICER destructive/config permissions", () => {
    const forbidden = [PERMISSIONS.ADMINS_MANAGE, PERMISSIONS.SETTINGS_MANAGE, PERMISSIONS.STUDENTS_MANAGE, PERMISSIONS.TRANSACTIONS_CORRECT];
    for (const perm of forbidden) {
      expect(ROLE_PERMISSIONS.FINANCE_OFFICER).not.toContain(perm);
    }
  });

  it("does not give ADMIN the ability to manage other admins or system settings", () => {
    // Only SUPER_ADMIN should hold these — Section 6 of the brief.
    expect(ROLE_PERMISSIONS.ADMIN).not.toContain(PERMISSIONS.ADMINS_MANAGE);
    expect(ROLE_PERMISSIONS.ADMIN).not.toContain(PERMISSIONS.SETTINGS_MANAGE);
    expect(ROLE_PERMISSIONS.ADMIN).not.toContain(PERMISSIONS.TRANSACTIONS_CORRECT);
  });

  it("every role name referenced in ROLE_PERMISSIONS is a real role", () => {
    const roleNames = new Set(Object.values(ROLES));
    for (const key of Object.keys(ROLE_PERMISSIONS)) {
      expect(roleNames.has(key as never)).toBe(true);
    }
  });

  it("has no duplicate permission codes", () => {
    const codes = Object.values(PERMISSIONS);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
