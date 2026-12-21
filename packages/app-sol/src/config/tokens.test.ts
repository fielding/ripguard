import { describe, it, expect } from "vitest";
import { NATIVE_MINT, TOKEN_PROGRAM_ID } from "@solana/spl-token";

import { TOKENS_BY_CLUSTER, findTokenBySymbol, findTokenByMint } from "./tokens";

const mainnet = TOKENS_BY_CLUSTER["mainnet-beta"];
const devnet = TOKENS_BY_CLUSTER.devnet;

describe("token registry", () => {
  it("defaults to SOL on every cluster", () => {
    expect(mainnet[0].symbol).toBe("SOL");
    expect(devnet[0].symbol).toBe("SOL");
  });

  it("pins the mainnet stablecoin mints and decimals", () => {
    expect(findTokenBySymbol("usdc", mainnet)?.mint.toBase58()).toBe(
      "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    );
    expect(findTokenBySymbol("usdt", mainnet)?.mint.toBase58()).toBe(
      "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
    );
    for (const t of mainnet.filter((t) => !t.native)) {
      expect(t.decimals).toBe(6);
      expect(t.tokenProgram.equals(TOKEN_PROGRAM_ID)).toBe(true);
      expect(t.note).toMatch(/freeze/i);
    }
  });

  it("devnet has Circle USDC and no USDT", () => {
    expect(findTokenBySymbol("USDC", devnet)?.mint.toBase58()).toBe(
      "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
    );
    expect(findTokenBySymbol("USDT", devnet)).toBeNull();
  });

  it("only SOL is native, and it uses the wSOL mint", () => {
    for (const list of [mainnet, devnet]) {
      const natives = list.filter((t) => t.native);
      expect(natives).toHaveLength(1);
      expect(natives[0].mint.equals(NATIVE_MINT)).toBe(true);
    }
  });

  it("symbols and mints are unique per cluster", () => {
    for (const list of [mainnet, devnet]) {
      expect(new Set(list.map((t) => t.symbol)).size).toBe(list.length);
      expect(new Set(list.map((t) => t.mint.toBase58())).size).toBe(list.length);
    }
  });

  it("resolves ?token= case-insensitively and rejects unknown values", () => {
    expect(findTokenBySymbol("UsDc", mainnet)?.symbol).toBe("USDC");
    expect(findTokenBySymbol("dai", mainnet)).toBeNull();
    expect(findTokenBySymbol("", mainnet)).toBeNull();
    expect(findTokenBySymbol(null, mainnet)).toBeNull();
  });

  it("finds tokens by mint", () => {
    const usdt = findTokenBySymbol("USDT", mainnet)!;
    expect(findTokenByMint(usdt.mint, mainnet)?.symbol).toBe("USDT");
  });
});
