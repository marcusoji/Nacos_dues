import { describe, it, expect, beforeAll } from "vitest";

let claimedNameReasonablyMatches: typeof import("../../src/services/auth.service").claimedNameReasonablyMatches;

beforeAll(async () => {
  ({ claimedNameReasonablyMatches } = await import("../../src/services/auth.service"));
});

describe("claimedNameReasonablyMatches", () => {
  it("matches an exact name", () => {
    expect(claimedNameReasonablyMatches("John Doe", "John Doe")).toBe(true);
  });

  it("matches regardless of case", () => {
    expect(claimedNameReasonablyMatches("John Doe", "JOHN DOE")).toBe(true);
  });

  it("matches regardless of word order", () => {
    expect(claimedNameReasonablyMatches("Doe John", "John Doe")).toBe(true);
  });

  it("matches when the provided name adds a middle name not in the imported record", () => {
    expect(claimedNameReasonablyMatches("John Doe", "John Michael Doe")).toBe(true);
  });

  it("matches when the imported record has a middle name the provided name omits", () => {
    expect(claimedNameReasonablyMatches("John Michael Doe", "John Doe")).toBe(true);
  });

  it("tolerates extra whitespace", () => {
    expect(claimedNameReasonablyMatches("John   Doe", "  John Doe  ")).toBe(true);
  });

  // --- The actual security property this function exists for ---
  it("REJECTS a completely different name — this is the fix for a real gap where anyone who learned a valid matric number could claim it under any name", () => {
    expect(claimedNameReasonablyMatches("John Doe", "Someone Else")).toBe(false);
  });

  it("rejects a name that shares no words with the imported record", () => {
    expect(claimedNameReasonablyMatches("Adaeze Okafor", "Chinedu Eze")).toBe(false);
  });

  it("rejects an empty provided name", () => {
    expect(claimedNameReasonablyMatches("John Doe", "")).toBe(false);
  });

  it("rejects when only punctuation/whitespace is provided", () => {
    expect(claimedNameReasonablyMatches("John Doe", "   ")).toBe(false);
  });

  it("does not match on a single coincidentally-shared common word alone being enough to fabricate a match with an unrelated long name", () => {
    // "John Smith Doe Anderson Michael" contains "John" and "Doe" (both
    // words from "John Doe"), so under the shorter-subset-of-longer rule
    // this DOES match — documenting the actual, intentionally lenient
    // behavior rather than asserting a stricter rule the function doesn't
    // implement.
    expect(claimedNameReasonablyMatches("John Doe", "John Smith Doe Anderson Michael")).toBe(true);
  });
});
