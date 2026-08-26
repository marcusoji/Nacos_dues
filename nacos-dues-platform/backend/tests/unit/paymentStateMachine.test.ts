import { describe, it, expect } from "vitest";
import {
  assertValidTransition,
  InvalidTransitionError,
  isTerminal,
  mapPaystackStatus,
  TRANSACTION_TRANSITIONS,
} from "../../src/constants/paymentStates";
import { TransactionStatus } from "@prisma/client";

describe("payment state machine", () => {
  it("allows the documented happy path: INITIATED -> PENDING -> SUCCESS", () => {
    expect(() => assertValidTransition("INITIATED", "PENDING")).not.toThrow();
    expect(() => assertValidTransition("PENDING", "SUCCESS")).not.toThrow();
  });

  it("allows the bank transfer path: PENDING -> PROCESSING -> SUCCESS", () => {
    expect(() => assertValidTransition("PENDING", "PROCESSING")).not.toThrow();
    expect(() => assertValidTransition("PROCESSING", "SUCCESS")).not.toThrow();
  });

  it("allows SUCCESS -> REVERSED and SUCCESS -> REFUNDED", () => {
    expect(() => assertValidTransition("SUCCESS", "REVERSED")).not.toThrow();
    expect(() => assertValidTransition("SUCCESS", "REFUNDED")).not.toThrow();
  });

  it("rejects resurrecting a terminal transaction back to PENDING", () => {
    expect(() => assertValidTransition("FAILED", "PENDING")).toThrow(InvalidTransitionError);
    expect(() => assertValidTransition("ABANDONED", "SUCCESS")).toThrow(InvalidTransitionError);
    expect(() => assertValidTransition("CANCELLED", "PENDING")).toThrow(InvalidTransitionError);
  });

  it("rejects skipping straight from INITIATED to SUCCESS", () => {
    // This is the exact shortcut a "fake successful payment button" would
    // need — it must be structurally impossible, not just discouraged.
    expect(() => assertValidTransition("INITIATED", "SUCCESS")).toThrow(InvalidTransitionError);
  });

  it("rejects moving a SUCCESS payment back to PENDING", () => {
    expect(() => assertValidTransition("SUCCESS", "PENDING")).toThrow(InvalidTransitionError);
  });

  it("treats same-state transitions as a no-op, not an error (idempotent webhook retry)", () => {
    expect(() => assertValidTransition("SUCCESS", "SUCCESS")).not.toThrow();
    expect(() => assertValidTransition("PENDING", "PENDING")).not.toThrow();
  });

  it("has no outgoing transitions from any terminal state", () => {
    const terminalStates: TransactionStatus[] = ["FAILED", "ABANDONED", "REVERSED", "REFUNDED", "CANCELLED"];
    for (const state of terminalStates) {
      expect(TRANSACTION_TRANSITIONS[state]).toEqual([]);
      expect(isTerminal(state)).toBe(true);
    }
  });

  it("does not mark PENDING or PROCESSING as terminal", () => {
    expect(isTerminal("PENDING")).toBe(false);
    expect(isTerminal("PROCESSING")).toBe(false);
    expect(isTerminal("INITIATED")).toBe(false);
  });

  describe("mapPaystackStatus", () => {
    it("maps known Paystack statuses correctly", () => {
      expect(mapPaystackStatus("success")).toBe("SUCCESS");
      expect(mapPaystackStatus("failed")).toBe("FAILED");
      expect(mapPaystackStatus("abandoned")).toBe("ABANDONED");
      expect(mapPaystackStatus("pending")).toBe("PROCESSING");
    });

    it("never maps an unrecognized status to SUCCESS", () => {
      // Safety property: if Paystack ever adds a new status value we don't
      // recognize, we must never default to granting value.
      const result = mapPaystackStatus("some_future_status_paystack_invents");
      expect(result).not.toBe("SUCCESS");
      expect(result).toBe("PROCESSING");
    });
  });
});
