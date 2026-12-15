import { describe, it, expect } from "vitest";
import {
  evaluatePaymentEligibility,
  isGraduatingLevel,
  normalizeLevel,
} from "../../src/utils/graduation";

describe("graduation rules", () => {
  it("normalises common level spellings", () => {
    expect(normalizeLevel("400")).toBe("400");
    expect(normalizeLevel("400L")).toBe("400");
    expect(normalizeLevel(" 400 Level ")).toBe("400");
    expect(normalizeLevel(null)).toBe("");
  });

  it("only 400 is a graduating level", () => {
    expect(isGraduatingLevel("400")).toBe(true);
    expect(isGraduatingLevel("400L")).toBe(true);
    expect(isGraduatingLevel("300")).toBe(false);
    expect(isGraduatingLevel(null)).toBe(false);
  });

  it("blocks suspended and withdrawn students", () => {
    expect(evaluatePaymentEligibility({ status: "SUSPENDED" })).toEqual({ allowed: false, reason: "SUSPENDED" });
    expect(evaluatePaymentEligibility({ status: "WITHDRAWN" })).toEqual({ allowed: false, reason: "WITHDRAWN" });
  });

  it("blocks a graduate without an extension", () => {
    expect(evaluatePaymentEligibility({ status: "GRADUATED", hasExtension: false })).toEqual({
      allowed: false,
      reason: "GRADUATED_WITHOUT_EXTENSION",
    });
  });

  it("allows a graduate with an extension to keep paying", () => {
    expect(evaluatePaymentEligibility({ status: "GRADUATED", hasExtension: true })).toEqual({ allowed: true });
  });

  it("allows active students", () => {
    expect(evaluatePaymentEligibility({ status: "ACTIVE" })).toEqual({ allowed: true });
  });
});
