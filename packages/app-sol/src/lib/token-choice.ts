/**
 * Which deposit token /create starts on: an explicit `?token=` link wins,
 * then the user's last pick on this device, then the cluster default (SOL).
 */
import {
  DEPOSIT_TOKENS,
  findTokenBySymbol,
  type DepositToken,
} from "@/config/tokens";

export const TOKEN_CHOICE_STORAGE_KEY = "ripguard-sol-token";

export function resolveTokenChoice(
  param: string | null,
  stored: string | null,
  tokens: readonly [DepositToken, ...DepositToken[]] = DEPOSIT_TOKENS,
): DepositToken {
  return (
    findTokenBySymbol(param, tokens) ??
    findTokenBySymbol(stored, tokens) ??
    tokens[0]
  );
}

export function readStoredTokenChoice(): string | null {
  try {
    return localStorage.getItem(TOKEN_CHOICE_STORAGE_KEY);
  } catch {
    return null; // storage disabled (private mode, in-app browsers)
  }
}

export function storeTokenChoice(symbol: string): void {
  try {
    localStorage.setItem(TOKEN_CHOICE_STORAGE_KEY, symbol);
  } catch {
    // Remembering the pick is a convenience; never block the form on it.
  }
}
