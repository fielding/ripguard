import { describe, it, expect } from "vitest";

import { TOKENS_BY_CLUSTER } from "@/config/tokens";
import { resolveTokenChoice } from "./token-choice";

const mainnet = TOKENS_BY_CLUSTER["mainnet-beta"];
const devnet = TOKENS_BY_CLUSTER.devnet;

describe("resolveTokenChoice", () => {
  it("defaults to SOL with no link and no stored pick", () => {
    expect(resolveTokenChoice(null, null, mainnet).symbol).toBe("SOL");
  });

  it("a ?token= link wins over the stored pick", () => {
    expect(resolveTokenChoice("usdt", "USDC", mainnet).symbol).toBe("USDT");
  });

  it("falls back to the stored pick when there is no link", () => {
    expect(resolveTokenChoice(null, "USDC", mainnet).symbol).toBe("USDC");
  });

  it("ignores values this cluster doesn't offer", () => {
    expect(resolveTokenChoice("USDT", null, devnet).symbol).toBe("SOL");
    expect(resolveTokenChoice("DAI", "USDT", devnet).symbol).toBe("SOL");
    expect(resolveTokenChoice("DAI", "USDC", devnet).symbol).toBe("USDC");
  });
});
