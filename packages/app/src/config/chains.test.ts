import { describe, it, expect, vi } from "vitest";
import {
  CHAINS,
  DEFAULT_CHAIN_ID,
  DEPLOYMENT_CHAINS,
  SUPPORTED_CHAIN_IDS,
  findDepositToken,
  getChainConfig,
  isSupportedChain,
  isSupportedDeploymentChain,
  parseRpcOverrides,
} from "./chains";

describe("chain registry", () => {
  it("contains Base mainnet (8453)", () => {
    const base = getChainConfig(8453);
    expect(base.name).toBe("Base");
    expect(base.chainId).toBe(8453);
    expect(base.isTestnet).toBe(false);
    expect(base.tokens[0].decimals).toBe(6);
  });

  it("contains Base Sepolia (84532)", () => {
    const sepolia = getChainConfig(84532);
    expect(sepolia.chainId).toBe(84532);
    expect(sepolia.isTestnet).toBe(true);
    expect(sepolia.tokens[0].decimals).toBe(6);
  });

  it("throws on unsupported chainId", () => {
    expect(() => getChainConfig(999_999)).toThrow(/Unsupported chainId: 999999/);
  });

  it("DEFAULT_CHAIN_ID resolves to a registered chain", () => {
    expect(() => getChainConfig(DEFAULT_CHAIN_ID)).not.toThrow();
  });

  it("every chain has valid addresses and positive numerics", () => {
    for (const chain of Object.values(CHAINS)) {
      expect(chain.sablierLockup, `${chain.name} sablierLockup`).toMatch(
        /^0x[a-fA-F0-9]{40}$/
      );
      for (const token of chain.tokens) {
        expect(token.address, `${chain.name} ${token.symbol}`).toMatch(/^0x[a-fA-F0-9]{40}$/);
        expect(token.decimals, `${chain.name} ${token.symbol} decimals`).toBeGreaterThan(0);
      }
      expect(chain.treasury, `${chain.name} treasury`).toMatch(/^0x[a-fA-F0-9]{40}$/);
      expect(chain.rpcUrls.length, `${chain.name} rpcUrls`).toBeGreaterThan(0);
      for (const url of chain.rpcUrls) {
        expect(url, `${chain.name} rpcUrl`).toMatch(/^https:\/\//);
      }
      expect(chain.explorerUrl, `${chain.name} explorerUrl`).toMatch(/^https:\/\//);
    }
  });

  it("SUPPORTED_CHAIN_IDS matches CHAINS keys", () => {
    expect([...SUPPORTED_CHAIN_IDS].sort()).toEqual(
      Object.keys(CHAINS).map(Number).sort()
    );
  });

  it("isSupportedChain recognizes registered chains", () => {
    expect(isSupportedChain(8453)).toBe(true);
    expect(isSupportedChain(84532)).toBe(true);
    expect(isSupportedChain(1)).toBe(true);
    expect(isSupportedChain(999_999)).toBe(false);
    expect(isSupportedChain(undefined)).toBe(false);
  });

  it("isSupportedDeploymentChain filters by deployment's testnet flag", () => {
    // Mainnet deployment: Base mainnet ✓, Base Sepolia ✗
    expect(isSupportedDeploymentChain(8453, false)).toBe(true);
    expect(isSupportedDeploymentChain(84532, false)).toBe(false);
    // Testnet deployment: Base Sepolia ✓, Base mainnet ✗
    expect(isSupportedDeploymentChain(84532, true)).toBe(true);
    expect(isSupportedDeploymentChain(8453, true)).toBe(false);
    // Unregistered chain: false either way
    expect(isSupportedDeploymentChain(999_999, false)).toBe(false);
    expect(isSupportedDeploymentChain(999_999, true)).toBe(false);
    expect(isSupportedDeploymentChain(undefined, false)).toBe(false);
  });

  it("USDC is every chain's default token", () => {
    for (const chain of Object.values(CHAINS)) {
      expect(chain.tokens[0].symbol, chain.name).toBe("USDC");
    }
  });

  it("offers USDT exactly where Tether has a real token", () => {
    const withUsdt = Object.values(CHAINS)
      .filter((c) => c.tokens.some((t) => t.symbol === "USDT"))
      .map((c) => c.chainId)
      .sort((a, b) => a - b);
    // Base has only thin bridged USDT; Optimism splits it across two contracts.
    expect(withUsdt).toEqual([1, 56, 137, 42161, 43114]);
  });

  it("lists each token once per chain", () => {
    for (const chain of Object.values(CHAINS)) {
      const symbols = chain.tokens.map((t) => t.symbol);
      const addresses = chain.tokens.map((t) => t.address.toLowerCase());
      expect(new Set(symbols).size, chain.name).toBe(symbols.length);
      expect(new Set(addresses).size, chain.name).toBe(addresses.length);
    }
  });

  it("flags Ethereum USDT's approve quirk and nothing else", () => {
    const flagged = Object.values(CHAINS).flatMap((c) =>
      c.tokens.filter((t) => t.requiresAllowanceReset).map((t) => `${c.chainId}:${t.symbol}`),
    );
    expect(flagged).toEqual(["1:USDT"]);
  });

  it("BNB Chain stablecoins are 18-decimal Binance-Peg", () => {
    const bsc = getChainConfig(56);
    expect(bsc.tokens.map((t) => t.address)).toEqual([
      "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
      "0x55d398326f99059fF775485246999027B3197955",
    ]);
    for (const token of bsc.tokens) {
      expect(token.decimals, `BNB ${token.symbol} is 18 decimals, not 6`).toBe(18);
      expect(token.note, `BNB ${token.symbol} must disclose Binance-Peg`).toMatch(/Binance-Peg/i);
    }
  });

  it("every other registered chain uses 6-decimal tokens", () => {
    for (const chain of Object.values(CHAINS)) {
      if (chain.chainId === 56) continue; // BNB is the documented exception
      for (const token of chain.tokens) {
        expect(token.decimals, `${chain.name} ${token.symbol} expected 6 decimals`).toBe(6);
      }
    }
  });

  it("findDepositToken matches addresses case-insensitively and rejects others", () => {
    const eth = getChainConfig(1);
    expect(findDepositToken(eth, "0xdac17f958d2ee523a2206206994597c13d831ec7")?.symbol).toBe("USDT");
    expect(findDepositToken(eth, "0x000000000000000000000000000000000000dEaD")).toBeNull();
  });

  it("all mainnet chains share the same treasury EOA", () => {
    const mainnetChains = Object.values(CHAINS).filter((c) => !c.isTestnet);
    const treasuries = new Set(mainnetChains.map((c) => c.treasury.toLowerCase()));
    expect(treasuries.size, "treasury must be the same address on every mainnet chain").toBe(1);
  });

  it("all 7 target EVM mainnet chains are present", () => {
    // Base, Ethereum, Arbitrum, Optimism, Polygon, Avalanche, BNB Chain
    const expected = [1, 10, 56, 137, 8453, 42161, 43114];
    for (const id of expected) {
      expect(isSupportedChain(id), `chainId ${id} must be in the registry`).toBe(true);
    }
  });
});

describe("DEPLOYMENT_CHAINS", () => {
  it("only contains chains matching the default chain's testnet flag", () => {
    const flag = getChainConfig(DEFAULT_CHAIN_ID).isTestnet;
    expect(DEPLOYMENT_CHAINS.length).toBeGreaterThan(0);
    for (const chain of DEPLOYMENT_CHAINS) {
      expect(chain.isTestnet, chain.name).toBe(flag);
    }
    expect(DEPLOYMENT_CHAINS.some((c) => c.chainId === DEFAULT_CHAIN_ID)).toBe(true);
  });
});

describe("parseRpcOverrides", () => {
  it("returns no overrides for an unset variable", () => {
    expect(parseRpcOverrides(undefined)).toEqual({});
    expect(parseRpcOverrides("")).toEqual({});
  });

  it("parses a chainId-keyed object of https URLs", () => {
    expect(
      parseRpcOverrides('{"8453":"https://base.example/v2/key","1":"https://eth.example"}'),
    ).toEqual({ 8453: "https://base.example/v2/key", 1: "https://eth.example" });
  });

  it("degrades to public defaults on malformed input instead of throwing", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(parseRpcOverrides("{not json")).toEqual({});
      expect(parseRpcOverrides('["https://a"]')).toEqual({});
      expect(parseRpcOverrides('"https://a"')).toEqual({});
      // Bad entries are dropped individually; good ones survive.
      expect(
        parseRpcOverrides('{"base":"https://a","8453":"http://insecure","1":"https://ok"}'),
      ).toEqual({ 1: "https://ok" });
      expect(error).toHaveBeenCalled();
    } finally {
      error.mockRestore();
    }
  });
});
