import { describe, it, expect, beforeAll } from "vitest";

let pickBestMatchingDues: typeof import("../../src/services/dues.service").pickBestMatchingDues;

beforeAll(async () => {
  ({ pickBestMatchingDues } = await import("../../src/services/dues.service"));
});

interface TestDues {
  id: string;
  amountKobo: bigint;
  assignments: {
    scopeType: "ALL" | "FACULTY" | "DEPARTMENT" | "LEVEL";
    facultyId: string | null;
    departmentId: string | null;
    level?: string | null;
  }[];
}

const student = { departmentId: "dept-csc", facultyId: "fac-foc", level: "400" };

describe("pickBestMatchingDues", () => {
  it("returns null when there are no dues at all", () => {
    expect(pickBestMatchingDues<TestDues>([], student)).toBeNull();
  });

  it("treats a Dues record with zero assignments as applying to everyone", () => {
    const dues: TestDues = { id: "d1", amountKobo: 500_000n, assignments: [] };
    expect(pickBestMatchingDues([dues], student)).toBe(dues);
  });

  it("matches an explicit ALL-scoped assignment", () => {
    const dues: TestDues = { id: "d1", amountKobo: 500_000n, assignments: [{ scopeType: "ALL", facultyId: null, departmentId: null }] };
    expect(pickBestMatchingDues([dues], student)).toBe(dues);
  });

  it("does not match a due scoped to a different department", () => {
    const dues: TestDues = {
      id: "d1",
      amountKobo: 500_000n,
      assignments: [{ scopeType: "DEPARTMENT", facultyId: null, departmentId: "some-other-dept" }],
    };
    expect(pickBestMatchingDues([dues], student)).toBeNull();
  });

  it("matches a due scoped to the student's own department", () => {
    const dues: TestDues = {
      id: "d1",
      amountKobo: 200_000n,
      assignments: [{ scopeType: "DEPARTMENT", facultyId: null, departmentId: "dept-csc" }],
    };
    expect(pickBestMatchingDues([dues], student)).toBe(dues);
  });

  it("prefers a DEPARTMENT match over an ALL match when both exist", () => {
    const allDues: TestDues = { id: "all", amountKobo: 500_000n, assignments: [{ scopeType: "ALL", facultyId: null, departmentId: null }] };
    const deptDues: TestDues = {
      id: "dept",
      amountKobo: 200_000n,
      assignments: [{ scopeType: "DEPARTMENT", facultyId: null, departmentId: "dept-csc" }],
    };
    // Order in the input array must not matter — try both orders.
    expect(pickBestMatchingDues([allDues, deptDues], student)?.id).toBe("dept");
    expect(pickBestMatchingDues([deptDues, allDues], student)?.id).toBe("dept");
  });

  it("prefers a DEPARTMENT match over a FACULTY match", () => {
    const facultyDues: TestDues = {
      id: "faculty",
      amountKobo: 300_000n,
      assignments: [{ scopeType: "FACULTY", facultyId: "fac-foc", departmentId: null }],
    };
    const deptDues: TestDues = {
      id: "dept",
      amountKobo: 200_000n,
      assignments: [{ scopeType: "DEPARTMENT", facultyId: null, departmentId: "dept-csc" }],
    };
    expect(pickBestMatchingDues([facultyDues, deptDues], student)?.id).toBe("dept");
  });

  it("prefers a FACULTY match over an ALL match", () => {
    const allDues: TestDues = { id: "all", amountKobo: 500_000n, assignments: [{ scopeType: "ALL", facultyId: null, departmentId: null }] };
    const facultyDues: TestDues = {
      id: "faculty",
      amountKobo: 300_000n,
      assignments: [{ scopeType: "FACULTY", facultyId: "fac-foc", departmentId: null }],
    };
    expect(pickBestMatchingDues([allDues, facultyDues], student)?.id).toBe("faculty");
  });

  it("only ever returns exactly one dues record, never a combination", () => {
    // This is the property that makes the admin "expected collection"
    // calculation safe from double-counting — see admin.service.ts
    // computeTotalExpectedKobo's comment.
    const d1: TestDues = { id: "d1", amountKobo: 500_000n, assignments: [{ scopeType: "ALL", facultyId: null, departmentId: null }] };
    const d2: TestDues = {
      id: "d2",
      amountKobo: 200_000n,
      assignments: [{ scopeType: "DEPARTMENT", facultyId: null, departmentId: "dept-csc" }],
    };
    const result = pickBestMatchingDues([d1, d2], student);
    expect(Array.isArray(result)).toBe(false);
    expect(result?.id).toBe("d2");
  });

  it("matches a LEVEL-scoped due for the student's own level", () => {
    const dues: TestDues = {
      id: "level400",
      amountKobo: 250_000n,
      assignments: [{ scopeType: "LEVEL", facultyId: null, departmentId: null, level: "400" }],
    };
    expect(pickBestMatchingDues([dues], student)).toBe(dues);
  });

  it("does not match a LEVEL-scoped due for a different level", () => {
    const dues: TestDues = {
      id: "level300",
      amountKobo: 250_000n,
      assignments: [{ scopeType: "LEVEL", facultyId: null, departmentId: null, level: "300" }],
    };
    expect(pickBestMatchingDues([dues], student)).toBeNull();
  });

  it("normalises '400 Level' when matching", () => {
    const dues: TestDues = {
      id: "level400",
      amountKobo: 250_000n,
      assignments: [{ scopeType: "LEVEL", facultyId: null, departmentId: null, level: "400 Level" }],
    };
    expect(pickBestMatchingDues([dues], { ...student, level: "400L" })).toBe(dues);
  });

  it("prefers a LEVEL match over FACULTY and ALL", () => {
    const allDues: TestDues = { id: "all", amountKobo: 500_000n, assignments: [{ scopeType: "ALL", facultyId: null, departmentId: null }] };
    const facultyDues: TestDues = {
      id: "faculty",
      amountKobo: 300_000n,
      assignments: [{ scopeType: "FACULTY", facultyId: "fac-foc", departmentId: null }],
    };
    const levelDues: TestDues = {
      id: "level",
      amountKobo: 250_000n,
      assignments: [{ scopeType: "LEVEL", facultyId: null, departmentId: null, level: "400" }],
    };
    expect(pickBestMatchingDues([allDues, facultyDues, levelDues], student)?.id).toBe("level");
  });

  it("still prefers DEPARTMENT over LEVEL", () => {
    const levelDues: TestDues = {
      id: "level",
      amountKobo: 250_000n,
      assignments: [{ scopeType: "LEVEL", facultyId: null, departmentId: null, level: "400" }],
    };
    const deptDues: TestDues = {
      id: "dept",
      amountKobo: 200_000n,
      assignments: [{ scopeType: "DEPARTMENT", facultyId: null, departmentId: "dept-csc" }],
    };
    expect(pickBestMatchingDues([levelDues, deptDues], student)?.id).toBe("dept");
  });

  it("returns null for a student who matches none of several scoped-but-not-ALL dues", () => {
    const otherDept: TestDues = {
      id: "d1",
      amountKobo: 500_000n,
      assignments: [{ scopeType: "DEPARTMENT", facultyId: null, departmentId: "some-other-dept" }],
    };
    const otherFaculty: TestDues = {
      id: "d2",
      amountKobo: 300_000n,
      assignments: [{ scopeType: "FACULTY", facultyId: "some-other-faculty", departmentId: null }],
    };
    expect(pickBestMatchingDues([otherDept, otherFaculty], student)).toBeNull();
  });
});
