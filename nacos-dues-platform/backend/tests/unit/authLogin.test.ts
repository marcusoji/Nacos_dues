import { describe, expect, it } from "vitest";
import { loginSchema } from "../../src/validators/auth.validators";
import { studentEmailFor } from "../../src/services/studentAccount.service";

describe("loginSchema", () => {
  it("accepts a student signing in with a matric number", () => {
    const result = loginSchema.safeParse({ matricNumber: "CSC/2022/041", password: "Nacos@2026" });
    expect(result.success).toBe(true);
  });

  it("still accepts an admin signing in with an email", () => {
    const result = loginSchema.safeParse({ email: "ADMIN@NACOS.ORG", password: "secret" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe("admin@nacos.org");
  });

  it("rejects a request with no identifier", () => {
    expect(loginSchema.safeParse({ password: "secret" }).success).toBe(false);
  });

  it("rejects a request with both identifiers", () => {
    expect(
      loginSchema.safeParse({ email: "admin@nacos.org", matricNumber: "CSC/2022/041", password: "secret" }).success
    ).toBe(false);
  });
});

describe("studentEmailFor", () => {
  it("builds a stable internal email from the matric number and student id", () => {
    expect(studentEmailFor({ id: "12345678-abcd", matricNumber: "CSC/2022/041" })).toBe(
      "csc2022041.12345678@students.nacos.local"
    );
  });

  it("does not collide when two matric formats sanitise to the same string", () => {
    const first = studentEmailFor({ id: "aaaaaaaa-1111", matricNumber: "CSC/2022/041" });
    const second = studentEmailFor({ id: "bbbbbbbb-2222", matricNumber: "CSC-2022-041" });
    expect(first).not.toBe(second);
  });
});
