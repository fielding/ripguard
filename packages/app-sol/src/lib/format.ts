/**
 * Token amount + countdown display helpers, shared by /create and /vaults.
 *
 * All bigint string math, no floats, so base-unit-exact values never pick
 * up binary rounding artifacts. Output must stay plain-decimal and
 * comma-free: the create page's Max button feeds `formatAmount` output back
 * into `parseAmount`.
 *
 * Every amount helper takes the token's decimals. SOL is 9 (lamports),
 * USDC and USDT are 6; the same bigint means very different money, so there
 * is deliberately no default.
 */

/** Anything that knows its decimals: a DepositToken or a vault's display. */
export interface HasDecimals {
  decimals: number;
}

export const SOL_DECIMALS = 9;
export const LAMPORTS_PER_SOL = 10n ** BigInt(SOL_DECIMALS);
const SOL: HasDecimals = { decimals: SOL_DECIMALS };

function scale(decimals: number): bigint {
  return 10n ** BigInt(decimals);
}

/** Parse a user-typed amount into base units. Null when malformed or more
 * precise than the token allows. */
export function parseAmount(input: string, token: HasDecimals): bigint | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const re = new RegExp(`^\\d+(\\.\\d{1,${token.decimals}})?$`);
  if (!re.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  const padded = frac.padEnd(token.decimals, "0");
  try {
    return BigInt(whole) * scale(token.decimals) + BigInt(padded);
  } catch {
    return null;
  }
}

/**
 * Format base units for display. Shows up to 4 fractional digits (truncated,
 * never rounded up: a claimable balance must not overpromise) and trims
 * trailing zeros.
 *
 * Amounts under 0.0001 fall back to two significant digits so a real
 * claimable drip never renders as a flat "0": small locks on hourly presets
 * produce per-reload amounts well below the 4-decimal floor.
 */
export function formatAmount(units: bigint, token: HasDecimals): string {
  const s = scale(token.decimals);
  const whole = units / s;
  const frac = units % s;
  if (frac === 0n) return whole.toString();
  const padded = frac.toString().padStart(token.decimals, "0");
  const trimmed = padded.slice(0, 4).replace(/0+$/, "");
  if (trimmed || whole !== 0n) {
    // Sub-0.0001 dust riding on a nonzero whole part stays truncated,
    // matching the EVM formatter's behavior for e.g. 1.00000005.
    return trimmed ? `${whole.toString()}.${trimmed}` : whole.toString();
  }
  const firstNonzero = padded.search(/[1-9]/);
  const digits = padded.slice(0, firstNonzero + 2).replace(/0+$/, "");
  return `0.${digits}`;
}

/** Base units as a JS number in whole tokens, for analytics and previews
 * only. Never feed the result back into amount math. */
export function toApproxNumber(units: bigint, token: HasDecimals): number {
  return Number(units) / Number(scale(token.decimals));
}

/** Lamports, for rent, headroom and fee copy that is always SOL whatever
 * token is being locked. */
export function formatLamports(lamports: bigint): string {
  return formatAmount(lamports, SOL);
}

/** Render seconds-until-next-unlock as a compact countdown. */
export function formatCountdown(seconds: bigint | null): string {
  if (seconds === null) return "—";
  if (seconds <= 0n) return "now";
  const s = Number(seconds);
  const d = Math.floor(s / 86_400);
  const h = Math.floor((s % 86_400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}
