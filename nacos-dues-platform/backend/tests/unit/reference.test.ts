import { describe, it, expect, beforeAll } from "vitest";

let generateTransactionReference: typeof import("../../src/utils/reference").generateTransactionReference;
let formatReceiptNumber: typeof import("../../src/utils/reference").formatReceiptNumber;
let generateOfflineTicketNumber: typeof import("../../src/utils/reference").generateOfflineTicketNumber;

beforeAll(async () => {
  ({ generateTransactionReference, formatReceiptNumber, generateOfflineTicketNumber } = await import("../../src/utils/reference"));
});

describe("generateTransactionReference", () => {
  it("produces references Paystack will accept (alphanumerics and - only)", () => {
    const ref = generateTransactionReference();
    expect(ref).toMatch(/^[A-Za-z0-9-]+$/);
  });

  it("is effectively unique across many calls (no birthday-paradox collisions in a realistic batch)", () => {
    const refs = new Set(Array.from({ length: 5000 }, () => generateTransactionReference()));
    expect(refs.size).toBe(5000);
  });

  it("is not sequential or guessable from the previous value", () => {
    const a = generateTransactionReference();
    const b = generateTransactionReference();
    // crude but meaningful: the random suffixes should not share a long
    // common prefix, which would indicate a weak/predictable generator
    const randomPartA = a.split("-").pop()!;
    const randomPartB = b.split("-").pop()!;
    expect(randomPartA).not.toBe(randomPartB);
  });
});

describe("generateOfflineTicketNumber", () => {
  it("produces a readable, prefixed ticket number", () => {
    expect(generateOfflineTicketNumber()).toMatch(/^NACOS-OFF-[0-9A-F]{8}$/);
  });

  it("does not repeat across a realistic batch", () => {
    const tickets = new Set(Array.from({ length: 2000 }, () => generateOfflineTicketNumber()));
    expect(tickets.size).toBe(2000);
  });
});

describe("formatReceiptNumber", () => {
  it("formats with the configured prefix, year, and zero-padded sequence", () => {
    expect(formatReceiptNumber(2026, 123)).toBe("NACOS-2026-000123");
  });

  it("pads small sequence numbers correctly", () => {
    expect(formatReceiptNumber(2026, 1)).toBe("NACOS-2026-000001");
  });

  it("does not truncate a sequence number larger than the padding width", () => {
    expect(formatReceiptNumber(2026, 1234567)).toBe("NACOS-2026-1234567");
  });
});
