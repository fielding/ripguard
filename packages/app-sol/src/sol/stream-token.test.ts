import { describe, it, expect } from "vitest";
import { Keypair, type Connection, type PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";

import { SOL_TOKEN, type DepositToken } from "@/config/tokens";
import { resolveStreamTokens } from "./stream-token";

const STABLE: DepositToken = {
  symbol: "USDC",
  mint: Keypair.generate().publicKey,
  decimals: 6,
  tokenProgram: TOKEN_PROGRAM_ID,
  native: false,
};

function mintAccount(decimals: number, owner: PublicKey) {
  const data = Buffer.alloc(82);
  data[44] = decimals;
  return { data, owner, lamports: 1, executable: false, rentEpoch: 0 };
}

function fakeConnection(accounts: Map<string, ReturnType<typeof mintAccount>>) {
  const calls: PublicKey[][] = [];
  const connection = {
    getMultipleAccountsInfo: async (keys: PublicKey[]) => {
      calls.push(keys);
      return keys.map((k) => accounts.get(k.toBase58()) ?? null);
    },
  } as unknown as Connection;
  return { connection, calls };
}

describe("resolveStreamTokens", () => {
  it("uses the registry for known mints without an RPC call", async () => {
    const { connection, calls } = fakeConnection(new Map());
    const out = await resolveStreamTokens(
      connection,
      [SOL_TOKEN.mint, STABLE.mint, SOL_TOKEN.mint],
      [SOL_TOKEN, STABLE],
    );
    expect(calls).toHaveLength(0);
    expect(out.get(SOL_TOKEN.mint.toBase58())).toMatchObject({ label: "SOL", decimals: 9 });
    expect(out.get(STABLE.mint.toBase58())).toMatchObject({ label: "USDC", decimals: 6 });
  });

  it("reads decimals and token program for an unknown mint, once", async () => {
    const mystery = Keypair.generate().publicKey;
    const { connection, calls } = fakeConnection(
      new Map([[mystery.toBase58(), mintAccount(8, TOKEN_2022_PROGRAM_ID)]]),
    );
    const out = await resolveStreamTokens(connection, [mystery, mystery], [SOL_TOKEN]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toHaveLength(1);
    const d = out.get(mystery.toBase58())!;
    expect(d.token).toBeNull();
    expect(d.decimals).toBe(8);
    expect(d.tokenProgram.equals(TOKEN_2022_PROGRAM_ID)).toBe(true);
    expect(d.label).toContain("…");
  });

  it("leaves an unreadable mint unresolved instead of throwing", async () => {
    const gone = Keypair.generate().publicKey;
    const { connection } = fakeConnection(new Map());
    const out = await resolveStreamTokens(connection, [gone], [SOL_TOKEN]);
    expect(out.has(gone.toBase58())).toBe(false);
  });
});
