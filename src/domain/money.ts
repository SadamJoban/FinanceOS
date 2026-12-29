/**
 * Money primitives — integer minor units only. NO floating point arithmetic
 * on authoritative monetary values.
 *
 * User text parsing and display formatting use exact string/int math and
 * browser/Node Intl respectively; both are deterministic and testable.
 */

import type { CurrencyCode } from "@/types";

export class MoneyError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "EMPTY_INPUT"
      | "INVALID_FORMAT"
      | "NEGATIVE_AMOUNT"
      | "AMOUNT_TOO_LARGE"
      | "NOT_AN_INTEGER"
      | "NOT_FINITE"
      | "UNKNOWN_CURRENCY"
      | "CURRENCY_MISMATCH",
  ) {
    super(message);
    this.name = "MoneyError";
  }
}

export interface CurrencyMeta {
  code: CurrencyCode;
  /** Number of minor units per major unit (2 for INR/USD…, 0 for JPY). */
  minorUnits: 0 | 2;
  symbol: string;
}

/** Supported display currencies. INR is the product default. */
export const CURRENCIES: Readonly<Record<string, CurrencyMeta>> = {
  INR: { code: "INR", minorUnits: 2, symbol: "₹" },
  USD: { code: "USD", minorUnits: 2, symbol: "$" },
  EUR: { code: "EUR", minorUnits: 2, symbol: "€" },
  GBP: { code: "GBP", minorUnits: 2, symbol: "£" },
  JPY: { code: "JPY", minorUnits: 0, symbol: "¥" },
  AUD: { code: "AUD", minorUnits: 2, symbol: "A$" },
  CAD: { code: "CAD", minorUnits: 2, symbol: "C$" },
  SGD: { code: "SGD", minorUnits: 2, symbol: "S$" },
  AED: { code: "AED", minorUnits: 2, symbol: "د.إ" },
};

export const DEFAULT_CURRENCY: CurrencyCode = "INR";

/** Hard ceiling for a single monetary value in minor units (₹90,000 crore). */
export const MAX_MONEY_MINOR = 9_000_000_000_000;

export function getCurrency(code: CurrencyCode): CurrencyMeta {
  const meta = CURRENCIES[code.toUpperCase()];
  if (!meta) {
    throw new MoneyError(`Unsupported currency: ${code}`, "UNKNOWN_CURRENCY");
  }
  return meta;
}

export function isSupportedCurrency(code: CurrencyCode): boolean {
  return code.toUpperCase() in CURRENCIES;
}

/** Asserts the value is a safe integer within the money ceiling. */
export function assertSafeAmount(amountMinor: number): void {
  if (!Number.isFinite(amountMinor)) {
    throw new MoneyError("Amount must be finite", "NOT_FINITE");
  }
  if (!Number.isInteger(amountMinor)) {
    throw new MoneyError(
      `Amount must be an integer number of minor units, got ${amountMinor}`,
      "NOT_AN_INTEGER",
    );
  }
  if (amountMinor > MAX_MONEY_MINOR || amountMinor < -MAX_MONEY_MINOR) {
    throw new MoneyError("Amount exceeds the supported maximum", "AMOUNT_TOO_LARGE");
  }
}

/**
 * Converts a major-unit decimal (e.g. 1234.56) to minor units using exact
 * decimal string semantics (no float rounding surprises). Prefer
 * `parseAmountToMinor` for user-entered text.
 */
export function fromMajor(major: number, code: CurrencyCode = DEFAULT_CURRENCY): number {
  if (!Number.isFinite(major)) {
    throw new MoneyError("Amount must be finite", "NOT_FINITE");
  }
  const meta = getCurrency(code);
  // Number#toString avoids the toFixed float truncation issue for decimals
  // such as 1.005; exponent-notation values are rejected by the parser.
  return parseAmountToMinor(major.toString(), code, { allowExponent: false });
}

/** Converts minor units to a plain major-unit decimal string, e.g. 123456 -> "1234.56". */
export function minorToMajorString(amountMinor: number, code: CurrencyCode = DEFAULT_CURRENCY): string {
  assertSafeAmount(amountMinor);
  const meta = getCurrency(code);
  const negative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  if (meta.minorUnits === 0) return `${negative ? "-" : ""}${abs.toString()}`;
  const major = Math.trunc(abs / 10 ** meta.minorUnits);
  const frac = (abs % 10 ** meta.minorUnits).toString().padStart(meta.minorUnits, "0");
  return `${negative ? "-" : ""}${major}.${frac}`;
}

export interface FormatMoneyOptions {
  /** BCP-47 locale. Defaults to en-IN for INR (Indian digit grouping). */
  locale?: string;
  /** Set false to omit the currency symbol/sign (e.g. "1,23,456.78"). */
  withSymbol?: boolean;
  /** Set true to force an explicit plus sign for positive values. */
  explicitPlus?: boolean;
}

/**
 * Formats minor units for display. Indian grouping for INR by default:
 * formatMoney(10000000, "INR") === "₹10,00,000.00".
 */
export function formatMoney(
  amountMinor: number,
  code: CurrencyCode = DEFAULT_CURRENCY,
  options: FormatMoneyOptions = {},
): string {
  assertSafeAmount(amountMinor);
  const meta = getCurrency(code);
  const locale = options.locale ?? (meta.code === "INR" ? "en-IN" : "en");
  const fractionDigits = meta.minorUnits;
  const formatter = new Intl.NumberFormat(locale, {
    style: options.withSymbol === false ? "decimal" : "currency",
    currency: meta.code,
    currencyDisplay: "symbol",
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
    signDisplay: options.explicitPlus ? "exceptZero" : "auto",
  });
  const major = amountMinor / 10 ** fractionDigits;
  return formatter.format(major);
}

/** Formats a signed delta like "+₹1,234.00" / "-₹567.89". */
export function formatDelta(
  amountMinor: number,
  code: CurrencyCode = DEFAULT_CURRENCY,
  options: FormatMoneyOptions = {},
): string {
  return formatMoney(amountMinor, code, { ...options, explicitPlus: true });
}

export interface ParseAmountOptions {
  allowExponent?: boolean;
}

/**
 * Validates comma grouping of an integer part against the two real-world
 * conventions FinanceOS accepts:
 * - Western: every group has exactly 3 digits ("1,234,567").
 * - Indian:  last group has 3 digits, middle groups have 2 ("1,23,45,678").
 * Mixed/ambiguous patterns such as "1,234,56" are rejected.
 */
function hasValidDigitGrouping(intPart: string): boolean {
  const groups = intPart.split(",");
  if (groups.some((g) => g.length === 0)) return false;
  const rest = groups.slice(1);
  const allThree = rest.every((g) => g.length === 3);
  const indianStyle =
    groups[groups.length - 1].length === 3 &&
    rest.slice(0, -1).every((g) => g.length === 2) &&
    (rest.length < 2 || groups[0].length <= 2);
  return allThree || indianStyle;
}

/**
 * Parses user-entered text into minor units with exact integer math.
 * Accepts "1,23,456.78", "123456.78", "₹ 1,234", ".5", "1,234".
 * Rejects negatives (direction is structural, not signed), junk, and
 * ambiguous grouping like "1,23.45". Rounds extra fraction digits half-up.
 */
export function parseAmountToMinor(
  raw: string,
  code: CurrencyCode = DEFAULT_CURRENCY,
  _options: ParseAmountOptions = {},
): number {
  const meta = getCurrency(code);
  let s = raw.trim();
  if (!s) throw new MoneyError("Amount is empty", "EMPTY_INPUT");

  // Strip whitespace (incl. NBSP), currency symbols, and ISO code text.
  s = s.replace(/[\s\u00A0\u2009]/g, "");
  s = s.split(meta.symbol).join("");
  const codeIdx = s.toUpperCase().lastIndexOf(meta.code);
  if (codeIdx !== -1) {
    s = (s.slice(0, codeIdx) + s.slice(codeIdx + meta.code.length)).trim();
  }

  if (s.startsWith("+")) s = s.slice(1);
  if (s.includes("-")) {
    throw new MoneyError("Amount must not be negative", "NEGATIVE_AMOUNT");
  }

  // Commas must sit between digits; then validate grouping structure.
  if (/(^|[^0-9]),|,([^0-9]|$)|,,/.test(s)) {
    throw new MoneyError(`Invalid digit grouping: "${raw}"`, "INVALID_FORMAT");
  }

  const [beforeDecimal] = s.split(".");
  if (beforeDecimal.includes(",") && !hasValidDigitGrouping(beforeDecimal)) {
    throw new MoneyError(`Invalid digit grouping: "${raw}"`, "INVALID_FORMAT");
  }
  s = s.replace(/,/g, "");

  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(s)) {
    throw new MoneyError(`Not a valid amount: "${raw}"`, "INVALID_FORMAT");
  }

  const [intPartRaw, fracPartRaw = ""] = s.split(".");
  const intPart = intPartRaw === "" ? "0" : intPartRaw;
  if (intPart.length > 13) {
    throw new MoneyError("Amount exceeds the supported maximum", "AMOUNT_TOO_LARGE");
  }

  const scale = 10 ** meta.minorUnits;
  let minor = Number(intPart) * scale;
  if (meta.minorUnits > 0) {
    const kept = fracPartRaw.slice(0, meta.minorUnits).padEnd(meta.minorUnits, "0");
    minor += kept === "" ? 0 : Number(kept);
    // Half-up rounding on the first discarded digit.
    if (fracPartRaw.length > meta.minorUnits && fracPartRaw[meta.minorUnits] >= "5") {
      minor += 1;
    }
  } else if (/^[1-9]/.test(fracPartRaw) || fracPartRaw === "5") {
    // Zero-decimal currency: any fractional part is rejected (rounding money away silently is unsafe).
    throw new MoneyError(
      `${meta.code} has no fractional units; "${raw}" cannot be represented`,
      "INVALID_FORMAT",
    );
  }

  assertSafeAmount(minor);
  return minor;
}

// ---------------------------------------------------------------------------
// Integer arithmetic helpers (currency-agnostic; callers own the currency)
// ---------------------------------------------------------------------------

export function addMinor(a: number, b: number): number {
  assertSafeAmount(a);
  assertSafeAmount(b);
  const sum = a + b;
  assertSafeAmount(sum);
  return sum;
}

export function subtractMinor(a: number, b: number): number {
  return addMinor(a, -b);
}

/** Quantity × unit price in minor units, exact integer math. */
export function multiplyByQuantity(unitPriceMinor: number, quantity: number): number {
  assertSafeAmount(unitPriceMinor);
  if (!Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity < 0) {
    throw new MoneyError("Quantity must be a non-negative integer", "INVALID_FORMAT");
  }
  const result = unitPriceMinor * quantity;
  assertSafeAmount(result);
  return result;
}

/** Splits an amount into n parts with the remainder distributed to the first parts. */
export function splitEvenly(amountMinor: number, parts: number): number[] {
  assertSafeAmount(amountMinor);
  if (!Number.isInteger(parts) || parts <= 0) {
    throw new MoneyError("Parts must be a positive integer", "INVALID_FORMAT");
  }
  const sign = amountMinor < 0 ? -1 : 1;
  const abs = Math.abs(amountMinor);
  const base = Math.floor(abs / parts);
  const remainder = abs - base * parts;
  const result: number[] = [];
  for (let i = 0; i < parts; i++) {
    result.push(sign * (base + (i < remainder ? 1 : 0)));
  }
  return result;
}

export function assertSameCurrency(a: CurrencyCode, b: CurrencyCode): void {
  if (a.toUpperCase() !== b.toUpperCase()) {
    throw new MoneyError(`Currency mismatch: ${a} vs ${b}`, "CURRENCY_MISMATCH");
  }
}
