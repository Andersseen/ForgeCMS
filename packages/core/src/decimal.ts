/** Exact decimals (spec 121): base-10 strings, never a JavaScript number. */

/** The most digits a decimal can hold, integer and fraction together. */
export const DECIMAL_MAX_PRECISION = 38;

const DECIMAL_PATTERN = /^(-?)(0|[1-9]\d*)(?:\.(\d+))?$/;
/** Sign, point and digits. Checked before the pattern runs, so input length is bounded. */
const MAX_LENGTH = DECIMAL_MAX_PRECISION + 3;

interface DecimalParts {
  negative: boolean;
  integer: string;
  fraction: string;
}

export function parseDecimal(value: unknown): DecimalParts | null {
  if (typeof value !== 'string' || value.length > MAX_LENGTH) return null;
  const match = DECIMAL_PATTERN.exec(value);
  if (!match) return null;
  return { negative: match[1] === '-', integer: match[2] ?? '0', fraction: match[3] ?? '' };
}

/**
 * `value` as ForgeCMS stores it: exactly `scale` fraction digits (`'19.9'` → `'19.90'`), no negative zero.
 * `null` when it is not a decimal string or has more fraction digits than `scale` — never rounded.
 */
export function canonicalDecimal(value: unknown, scale: number): string | null {
  const parts = parseDecimal(value);
  if (!parts || parts.fraction.length > scale) return null;
  const fraction = parts.fraction.padEnd(scale, '0');
  const digits = scale > 0 ? `${parts.integer}.${fraction}` : parts.integer;
  return parts.negative && /[1-9]/.test(digits) ? `-${digits}` : digits;
}

/** Numeric order of two decimal strings: negative, `0` or positive. Throws on anything else. */
export function compareDecimals(a: string, b: string): number {
  const left = parseDecimal(a);
  const right = parseDecimal(b);
  if (!left || !right) throw new TypeError('compareDecimals expects two decimal strings');
  const scale = Math.max(left.fraction.length, right.fraction.length);
  const units = ({ negative, integer, fraction }: DecimalParts) => {
    const value = BigInt(integer + fraction.padEnd(scale, '0'));
    return negative ? -value : value;
  };
  const difference = units(left) - units(right);
  return difference < 0n ? -1 : difference > 0n ? 1 : 0;
}

/** Digits before the point that count against the precision: a lone `0` does not. */
export function integerDigits(value: string): number {
  const integer = parseDecimal(value)?.integer ?? '';
  return integer === '0' ? 0 : integer.length;
}
