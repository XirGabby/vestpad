import { describe, expect, it } from "vitest";
import {
  claimableNow,
  scheduleStatus,
  scheduleToDatum,
  validateSchedule,
  vestedQuantity,
  type ScheduleInput,
} from "./vesting.js";

const base: ScheduleInput = {
  beneficiaryKeyHash: "a".repeat(56),
  lockerKeyHash: "b".repeat(56),
  lovelace: 100_000_000n,
  startTime: 1_000,
  endTime: 11_000,
  recoveryTime: 21_000,
};

describe("validateSchedule", () => {
  it("accepts a well-formed schedule", () => {
    expect(validateSchedule(base)).toEqual([]);
  });
  it("rejects start >= end", () => {
    expect(validateSchedule({ ...base, startTime: 11_000 })).not.toEqual([]);
  });
  it("rejects end >= recovery", () => {
    expect(validateSchedule({ ...base, recoveryTime: 11_000 })).not.toEqual([]);
  });
  it("rejects bad key hashes and non-positive amounts", () => {
    expect(validateSchedule({ ...base, beneficiaryKeyHash: "xyz" })).not.toEqual([]);
    expect(validateSchedule({ ...base, lovelace: 0n })).not.toEqual([]);
  });
});

describe("schedule math (mirrors on-chain vested_quantity)", () => {
  it("zero before/at start, full at/after end", () => {
    expect(vestedQuantity(1000n, 100, 200, 50)).toBe(0n);
    expect(vestedQuantity(1000n, 100, 200, 100)).toBe(0n);
    expect(vestedQuantity(1000n, 100, 200, 200)).toBe(1000n);
    expect(vestedQuantity(1000n, 100, 200, 999)).toBe(1000n);
  });
  it("linear and floored in between", () => {
    expect(vestedQuantity(1000n, 100, 200, 150)).toBe(500n);
    expect(vestedQuantity(10n, 0, 3, 1)).toBe(3n);
  });
});

describe("status + claimable", () => {
  const datum = scheduleToDatum(base);
  it("status transitions", () => {
    expect(scheduleStatus(datum, 500)).toBe("locked");
    expect(scheduleStatus(datum, 6_000)).toBe("vesting");
    expect(scheduleStatus(datum, 11_000)).toBe("fully-vested");
    expect(scheduleStatus(datum, 21_001)).toBe("recoverable");
  });
  it("claimable at midpoint is half", () => {
    expect(claimableNow(datum, 6_000)[0]?.quantity).toBe(50_000_000n);
  });
  it("datum carries ada bundle and credentials", () => {
    expect(datum.vesting).toEqual([{ policyId: "", assetName: "", total: 100_000_000n }]);
    expect(datum.beneficiary).toEqual({ kind: "key", hash: "a".repeat(56) });
  });
});
