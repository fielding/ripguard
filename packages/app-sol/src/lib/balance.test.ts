import { describe, it, expect } from "vitest";
import { Keypair } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";

import { SOL_TOKEN, type DepositToken } from "@/config/tokens";
import { LOCK_HEADROOM_LAMPORTS, checkLockBalance, maxDeposit } from "./balance";

const STABLE: DepositToken = {
  symbol: "USDC",
  mint: Keypair.generate().publicKey,
  decimals: 6,
  tokenProgram: TOKEN_PROGRAM_ID,
  native: false,
};

const SOL = (n: number) => BigInt(Math.round(n * 1e9));
const USD = (n: number) => BigInt(Math.round(n * 1e6));

describe("checkLockBalance: native SOL", () => {
  it("passes when the deposit plus rent headroom fits", () => {
    expect(
      checkLockBalance({
        token: SOL_TOKEN,
        amount: SOL(1),
        solBalance: SOL(1) + LOCK_HEADROOM_LAMPORTS,
        tokenBalance: null,
      }),
    ).toBeNull();
  });

  it("fails one lamport short of deposit plus headroom", () => {
    expect(
      checkLockBalance({
        token: SOL_TOKEN,
        amount: SOL(1),
        solBalance: SOL(1) + LOCK_HEADROOM_LAMPORTS - 1n,
        tokenBalance: null,
      }),
    ).toEqual({
      kind: "native",
      haveLamports: SOL(1) + LOCK_HEADROOM_LAMPORTS - 1n,
      lockLamports: SOL(1),
    });
  });

  it("ignores tokenBalance for SOL", () => {
    expect(
      checkLockBalance({
        token: SOL_TOKEN,
        amount: SOL(1),
        solBalance: SOL(2),
        tokenBalance: 0n,
      }),
    ).toBeNull();
  });
});

describe("checkLockBalance: SPL token", () => {
  it("passes with enough token and enough SOL for rent", () => {
    expect(
      checkLockBalance({
        token: STABLE,
        amount: USD(100),
        solBalance: LOCK_HEADROOM_LAMPORTS,
        tokenBalance: USD(100),
      }),
    ).toBeNull();
  });

  it("does not add the SOL headroom to a USDC amount", () => {
    // 100 USDC = 100_000_000 units; adding 27_000_000 lamports to it would
    // wrongly demand 127 USDC.
    expect(
      checkLockBalance({
        token: STABLE,
        amount: USD(100),
        solBalance: SOL(1),
        tokenBalance: USD(100),
      }),
    ).toBeNull();
  });

  it("reports a token shortfall in token units", () => {
    expect(
      checkLockBalance({
        token: STABLE,
        amount: USD(100),
        solBalance: SOL(1),
        tokenBalance: USD(99.99),
      }),
    ).toEqual({ kind: "token", haveUnits: USD(99.99), needUnits: USD(100) });
  });

  it("reports missing rent when the wallet holds the token but too little SOL", () => {
    expect(
      checkLockBalance({
        token: STABLE,
        amount: USD(100),
        solBalance: SOL(0.005),
        tokenBalance: USD(500),
      }),
    ).toEqual({ kind: "rent", haveLamports: SOL(0.005) });
  });

  it("returns null while either balance is loading", () => {
    const base = { token: STABLE, amount: USD(1) };
    expect(checkLockBalance({ ...base, solBalance: null, tokenBalance: USD(5) })).toBeNull();
    expect(checkLockBalance({ ...base, solBalance: SOL(1), tokenBalance: null })).toBeNull();
  });
});

describe("maxDeposit", () => {
  it("SOL keeps the rent headroom back", () => {
    expect(
      maxDeposit({ token: SOL_TOKEN, solBalance: SOL(1), tokenBalance: null }),
    ).toBe(SOL(1) - LOCK_HEADROOM_LAMPORTS);
  });

  it("SOL at or under the headroom has nothing to lock", () => {
    expect(
      maxDeposit({ token: SOL_TOKEN, solBalance: LOCK_HEADROOM_LAMPORTS, tokenBalance: null }),
    ).toBeNull();
  });

  it("an SPL token can be locked in full", () => {
    expect(
      maxDeposit({ token: STABLE, solBalance: SOL(0), tokenBalance: USD(42.5) }),
    ).toBe(USD(42.5));
  });

  it("an empty SPL balance has nothing to lock", () => {
    expect(maxDeposit({ token: STABLE, solBalance: SOL(1), tokenBalance: 0n })).toBeNull();
  });
});
