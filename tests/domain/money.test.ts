import { describe, expect, it } from "vitest";
import {
  MAX_MONEY_MINOR,
  addMinor,
  assertSameCurrency,
  formatDelta,
  formatMoney,
  fromMajor,
  getCurrency,
  minorToMajorString,
  multiplyByQuantity,
  parseAmountToMinor,
  splitEvenly,
  subtractMinor,
  MoneyError,
} from "@/domain/money";

describe("money: parsing user text", () => {
  it("parses plain integers", () => {
    expect(parseAmountToMinor("123456")).toBe(12345600);
  });

  it("parses decimals", () => {
    expect(parseAmountToMinor("1234.56")).toBe(123456);
    expect(parseAmountToMinor("0.5")).toBe(50);
    expect(parseAmountToMinor(".5")).toBe(50);
  });

  it("parses Indian digit grouping", () => {
    expect(parseAmountToMinor("1,23,456.78")).toBe(12345678);
    expect(parseAmountToMinor("10,00,000")).toBe(100000000);
  });

  it("parses western grouping too", () => {
    expect(parseAmountToMinor("1,234,567.89")).toBe(123456789);
  });

  it("strips currency symbols and code text", () => {
    expect(parseAmountToMinor("₹ 1,234.5", "INR")).toBe(123450);
    expect(parseAmountToMinor("INR 999", "INR")).toBe(99900);
  });

  it("handles trailing decimal point", () => {
    expect(parseAmountToMinor("42.")).toBe(4200);
  });

  it("rounds extra fraction digits half-up", () => {
    expect(parseAmountToMinor("0.125")).toBe(13); // 12.5p -> 13p
    expect(parseAmountToMinor("0.124")).toBe(12);
    expect(parseAmountToMinor("1.999")).toBe(200); // 199.9p -> 200p
  });

  it("rejects negative amounts", () => {
    expect(() => parseAmountToMinor("-100")).toThrow(MoneyError);
    expect(() => parseAmountToMinor("100-200")).toThrow(MoneyError);
  });

  it("rejects junk and ambiguous formats", () => {
    expect(() => parseAmountToMinor("")).toThrow(MoneyError);
    expect(() => parseAmountToMinor("abc")).toThrow(MoneyError);
    expect(() => parseAmountToMinor("12.34.56")).toThrow(MoneyError);
    expect(() => parseAmountToMinor("1,23.45")).toThrow(MoneyError);
    expect(() => parseAmountToMinor("12,")).toThrow(MoneyError);
    expect(() => parseAmountToMinor("1e5")).toThrow(MoneyError);
    expect(() => parseAmountToMinor("0x1F")).toThrow(MoneyError);
  });

  it("rejects fractional parts for zero-decimal currencies", () => {
    expect(() => parseAmountToMinor("1234.50", "JPY")).toThrow(MoneyError);
    expect(parseAmountToMinor("1234", "JPY")).toBe(1234);
  });

  it("rejects amounts above the ceiling", () => {
    expect(() => parseAmountToMinor("90000000001")).toThrow(MoneyError);
  });
});

describe("money: major <-> minor conversion", () => {
  it("converts major decimals exactly", () => {
    expect(fromMajor(1234.56)).toBe(123456);
    expect(fromMajor(0.1)).toBe(10);
    expect(fromMajor(1.005)).toBe(101); // exact decimal semantics, no float drift
    expect(fromMajor(0)).toBe(0);
  });

  it("converts minor back to major string", () => {
    expect(minorToMajorString(123456)).toBe("1234.56");
    expect(minorToMajorString(5)).toBe("0.05");
    expect(minorToMajorString(-123456)).toBe("-1234.56");
    expect(minorToMajorString(1234, "JPY")).toBe("1234");
  });
});

describe("money: formatting", () => {
  it("formats INR with Indian digit grouping", () => {
    expect(formatMoney(100000000, "INR", { locale: "en-IN" })).toBe("₹10,00,000.00");
    expect(formatMoney(123456, "INR", { locale: "en-IN" })).toBe("₹1,234.56");
  });

  it("formats without symbol", () => {
    expect(formatMoney(123456, "INR", { locale: "en-IN", withSymbol: false })).toBe("1,234.56");
  });

  it("formats signed deltas", () => {
    expect(formatDelta(123456, "INR", { locale: "en-IN" })).toBe("+₹1,234.56");
    expect(formatDelta(-123456, "INR", { locale: "en-IN" })).toBe("-₹1,234.56");
  });

  it("formats zero-decimal currencies", () => {
    expect(formatMoney(1234, "JPY", { locale: "en" })).toBe("¥1,234");
  });

  it("formats other currencies with standard grouping", () => {
    expect(formatMoney(123456, "USD", { locale: "en" })).toBe("$1,234.56");
  });
});

describe("money: arithmetic helpers", () => {
  it("adds and subtracts safely", () => {
    expect(addMinor(100, 250)).toBe(350);
    expect(subtractMinor(250, 100)).toBe(150);
  });

  it("rejects non-integer arithmetic results beyond safe bounds", () => {
    expect(() => addMinor(MAX_MONEY_MINOR, 1)).toThrow(MoneyError);
    expect(() => addMinor(10.5, 1)).toThrow(MoneyError);
  });

  it("multiplies by quantity exactly", () => {
    expect(multiplyByQuantity(1999, 3)).toBe(5997);
    expect(() => multiplyByQuantity(100, -1)).toThrow(MoneyError);
  });

  it("splits amounts evenly with remainder distribution", () => {
    expect(splitEvenly(100, 3)).toEqual([34, 33, 33]);
    expect(splitEvenly(100, 4)).toEqual([25, 25, 25, 25]);
    expect(splitEvenly(-100, 3)).toEqual([-34, -33, -33]);
  });
});

describe("money: currency metadata", () => {
  it("exposes INR metadata", () => {
    const meta = getCurrency("INR");
    expect(meta.minorUnits).toBe(2);
    expect(meta.symbol).toBe("₹");
  });

  it("rejects unknown currency codes", () => {
    expect(() => getCurrency("XYZ")).toThrow(MoneyError);
  });

  it("checks currency equality case-insensitively", () => {
    expect(() => assertSameCurrency("INR", "inr")).not.toThrow();
    expect(() => assertSameCurrency("INR", "USD")).toThrow(MoneyError);
  });
});
