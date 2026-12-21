/**
 * Deposit tokens the Solana app can lock, per cluster.
 *
 * Mirrors the EVM app's per-chain `tokens` list (packages/app/src/config/
 * chains.ts). The first entry of each list is the default selection.
 *
 * `tokenProgram` is explicit on purpose: every instruction we build passes it
 * through, so adding a Token-2022 mint means setting it here, not hunting for
 * hardcoded TOKEN_PROGRAM_IDs. Mints are read from chain before they go in
 * this file; see docs/plans/solana-stablecoins.md.
 */
import { PublicKey } from "@solana/web3.js";
import { NATIVE_MINT, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { NETWORK, type SolanaCluster } from "./solsab";

export type TokenSymbol = "SOL" | "USDC" | "USDT";

export interface DepositToken {
  symbol: TokenSymbol;
  mint: PublicKey;
  decimals: number;
  tokenProgram: PublicKey;
  /** Native SOL: wrapped to wSOL inside the lock, unwrapped on claim. */
  native: boolean;
  /** Shown next to the token where it changes what the user is trusting. */
  note?: string;
}

export const SOL_TOKEN: DepositToken = {
  symbol: "SOL",
  mint: NATIVE_MINT,
  decimals: 9,
  tokenProgram: TOKEN_PROGRAM_ID,
  native: true,
};

// Both stablecoins can be frozen by their issuer (each mint has a freeze
// authority). RipGuard and Sablier cannot freeze a lock; the issuer can
// freeze any holder's account, including a stream's. Say so where users pick
// the token, the same way the EVM app notes USDT0 and Binance-Peg.
const ISSUER_FREEZE_NOTE =
  "Issued by a company that can freeze any account holding it. RipGuard and Sablier can't touch your lock; the issuer can.";

// Mainnet mints, read from chain 2026-12: classic SPL Token program,
// 6 decimals, freeze authority set.
const USDC_MAINNET: DepositToken = {
  symbol: "USDC",
  mint: new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
  decimals: 6,
  tokenProgram: TOKEN_PROGRAM_ID,
  native: false,
  note: `USDC by Circle. ${ISSUER_FREEZE_NOTE}`,
};

const USDT_MAINNET: DepositToken = {
  symbol: "USDT",
  mint: new PublicKey("Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"),
  decimals: 6,
  tokenProgram: TOKEN_PROGRAM_ID,
  native: false,
  note: `USDT by Tether. ${ISSUER_FREEZE_NOTE}`,
};

// Circle's devnet USDC (faucet.circle.com). There is no canonical devnet
// USDT, so devnet offers SOL and USDC only.
const USDC_DEVNET: DepositToken = {
  ...USDC_MAINNET,
  mint: new PublicKey("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU"),
};

type TokenList = readonly [DepositToken, ...DepositToken[]];

// First entry is the default selection: SOL, so existing users and links
// behave as before.
export const TOKENS_BY_CLUSTER: Record<SolanaCluster, TokenList> = {
  "mainnet-beta": [SOL_TOKEN, USDC_MAINNET, USDT_MAINNET],
  devnet: [SOL_TOKEN, USDC_DEVNET],
};

export const DEPOSIT_TOKENS: TokenList = TOKENS_BY_CLUSTER[NETWORK];

export function findTokenByMint(
  mint: PublicKey,
  tokens: readonly DepositToken[] = DEPOSIT_TOKENS,
): DepositToken | null {
  return tokens.find((t) => t.mint.equals(mint)) ?? null;
}

/** Resolve a `?token=` value (case-insensitive) to a token on this cluster. */
export function findTokenBySymbol(
  symbol: string | null | undefined,
  tokens: readonly DepositToken[] = DEPOSIT_TOKENS,
): DepositToken | null {
  if (!symbol) return null;
  const want = symbol.toUpperCase();
  return tokens.find((t) => t.symbol === want) ?? null;
}

/**
 * What a vault needs to render and claim a stream: the registry entry when
 * we know the mint, otherwise a label plus the decimals and owning token
 * program read from the mint account.
 */
export interface StreamTokenDisplay {
  label: string;
  decimals: number;
  tokenProgram: PublicKey;
  token: DepositToken | null;
}

export function displayForKnownToken(token: DepositToken): StreamTokenDisplay {
  return {
    label: token.symbol,
    decimals: token.decimals,
    tokenProgram: token.tokenProgram,
    token,
  };
}

export function displayForUnknownMint(
  mint: PublicKey,
  decimals: number,
  tokenProgram: PublicKey,
): StreamTokenDisplay {
  const s = mint.toBase58();
  return {
    label: `${s.slice(0, 4)}…${s.slice(-4)}`,
    decimals,
    tokenProgram,
    token: null,
  };
}
