/**
 * Pre-flight balance checks for /create, kept pure so they can be tested.
 *
 * A lock always needs SOL for rent, whatever token is deposited, and an SPL
 * deposit is a second, independent balance in different units. Checking
 * `amount + headroom` against one number is only correct for native SOL.
 */
import type { DepositToken } from "@/config/tokens";

// Headroom kept aside for the rent the lock tx pays. A lock spins up a stack
// of brand-new accounts the creator funds: the deposit-token ATA (wSOL for
// SOL locks), the stream NFT mint, stream-data PDA + its ATA, the recipient
// NFT ATA, Metaplex metadata + master edition, and, on the first lock per
// token, the treasury's fee ATA. Mainnet simulation put a first-time lock at
// ~0.026 SOL of rent, and the fee payer must also stay above its own
// rent-exempt floor (~0.0009 SOL). 0.005 SOL (an old value) badly
// underquoted this, so "Max" and the balance check passed transactions the
// chain then rejected for insufficient lamports.
export const LOCK_HEADROOM_LAMPORTS = 27_000_000n; // ~0.027 SOL

export type BalanceShortfall =
  /** SOL lock: deposit and rent come out of the same native balance. */
  | { kind: "native"; haveLamports: bigint; lockLamports: bigint }
  /** SPL lock: not enough of the token itself. */
  | { kind: "token"; haveUnits: bigint; needUnits: bigint }
  /** SPL lock: enough token, not enough SOL for the account rent. */
  | { kind: "rent"; haveLamports: bigint };

export interface BalanceInputs {
  token: DepositToken;
  /** Deposit in the token's base units. */
  amount: bigint;
  /** Native SOL, in lamports. Null while unknown. */
  solBalance: bigint | null;
  /** Balance of `token` in base units. Ignored for native SOL; null while
   * unknown. */
  tokenBalance: bigint | null;
}

/** Null when the lock is affordable or a balance is still loading. */
export function checkLockBalance(i: BalanceInputs): BalanceShortfall | null {
  if (i.amount <= 0n || i.solBalance === null) return null;
  if (i.token.native) {
    return i.solBalance < i.amount + LOCK_HEADROOM_LAMPORTS
      ? { kind: "native", haveLamports: i.solBalance, lockLamports: i.amount }
      : null;
  }
  if (i.tokenBalance === null) return null;
  if (i.tokenBalance < i.amount) {
    return { kind: "token", haveUnits: i.tokenBalance, needUnits: i.amount };
  }
  if (i.solBalance < LOCK_HEADROOM_LAMPORTS) {
    return { kind: "rent", haveLamports: i.solBalance };
  }
  return null;
}

/**
 * The most the Max button should fill in, in the token's base units, or
 * null when there is nothing lockable. SOL keeps the rent headroom back; an
 * SPL token can be locked in full because rent is paid in SOL and the 0.5%
 * fee comes out of the deposit.
 */
export function maxDeposit(
  i: Omit<BalanceInputs, "amount">,
): bigint | null {
  if (i.token.native) {
    if (i.solBalance === null || i.solBalance <= LOCK_HEADROOM_LAMPORTS) return null;
    return i.solBalance - LOCK_HEADROOM_LAMPORTS;
  }
  if (i.tokenBalance === null || i.tokenBalance <= 0n) return null;
  return i.tokenBalance;
}
