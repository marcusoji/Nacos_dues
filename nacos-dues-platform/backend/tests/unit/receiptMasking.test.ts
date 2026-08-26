import { describe, it, expect, beforeAll } from "vitest";

let maskName: typeof import("../../src/services/receipt.service").maskName;
let maskMatric: typeof import("../../src/services/receipt.service").maskMatric;

beforeAll(async () => {
  ({ maskName, maskMatric } = await import("../../src/services/receipt.service"));
});

describe("maskMatric", () => {
  it("does not throw for any matric length from 1 to 20 characters", () => {
    // This is the regression test for a real bug: the original
    // implementation called "*".repeat(length - 6), which throws a
    // RangeError for any negative count — reachable for any matric number
    // shorter than 6 characters, which is valid input (min length is 4).
    for (let len = 1; len <= 20; len++) {
      const matric = "A".repeat(len);
      expect(() => maskMatric(matric)).not.toThrow();
    }
  });

  it("specifically does not throw for a 5-character matric (the exact length that used to crash)", () => {
    expect(() => maskMatric("A1234")).not.toThrow();
  });

  it("never returns a string longer than reasonable given the input", () => {
    // Guards against the "overlap" failure mode a naive fix could introduce
    // (e.g. showing more characters than the original had).
    for (const matric of ["AB", "ABCD", "ABCDE", "ABCDEF", "ABCDEFG", "CSC/2022/041"]) {
      const masked = maskMatric(matric);
      expect(masked.length).toBeLessThanOrEqual(Math.max(matric.length, 4));
    }
  });

  it("masks the middle of a realistic matric number, preserving format-recognizable start/end", () => {
    const masked = maskMatric("CSC/2022/041");
    expect(masked.startsWith("CSC")).toBe(true);
    expect(masked.endsWith("041")).toBe(true);
    expect(masked).toContain("*");
  });

  it("does not reveal the full matric number for any length", () => {
    for (const matric of ["AB12", "AB123", "AB1234", "AB12345", "CSC/2022/041"]) {
      expect(maskMatric(matric)).not.toBe(matric);
    }
  });
});

describe("maskName", () => {
  it("masks each word of a multi-word name", () => {
    const masked = maskName("John Doe");
    expect(masked).not.toBe("John Doe");
    expect(masked).toContain("*");
  });

  it("does not throw for a single-character name", () => {
    expect(() => maskName("A")).not.toThrow();
  });

  it("preserves word count (one masked token per original word)", () => {
    const masked = maskName("John Michael Doe");
    expect(masked.split(" ")).toHaveLength(3);
  });
});
