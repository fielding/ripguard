/**
 * Resolve each discovered stream's deposit mint to something the vaults page
 * can render and claim.
 *
 * Discovery returns every stream the user sent, whatever the mint, so a
 * vault can hold a token this build doesn't list (an older deployment's
 * token, or a lock made outside RipGuard). Those still need correct decimals
 * and the right token program to display and claim, so we read them from
 * the mint account instead of guessing.
 */
import { type Connection, PublicKey } from "@solana/web3.js";
import {
  DEPOSIT_TOKENS,
  displayForKnownToken,
  displayForUnknownMint,
  findTokenByMint,
  type DepositToken,
  type StreamTokenDisplay,
} from "@/config/tokens";

/** Decimals byte offset in an SPL / Token-2022 mint account: mint
 * authority option (36) + supply (8). */
const MINT_DECIMALS_OFFSET = 44;

export async function resolveStreamTokens(
  connection: Connection,
  mints: PublicKey[],
  tokens: readonly DepositToken[] = DEPOSIT_TOKENS,
): Promise<Map<string, StreamTokenDisplay>> {
  const out = new Map<string, StreamTokenDisplay>();
  const unknown: PublicKey[] = [];
  for (const mint of mints) {
    const key = mint.toBase58();
    if (out.has(key) || unknown.some((m) => m.equals(mint))) continue;
    const token = findTokenByMint(mint, tokens);
    if (token) out.set(key, displayForKnownToken(token));
    else unknown.push(mint);
  }
  if (unknown.length === 0) return out;

  const infos = await connection.getMultipleAccountsInfo(unknown, "confirmed");
  unknown.forEach((mint, i) => {
    const info = infos[i];
    // An unreadable mint keeps its stream visible rather than failing the
    // whole page; claims for it still go through the token program it was
    // created under once the account is readable again.
    if (!info || info.data.length <= MINT_DECIMALS_OFFSET) return;
    out.set(
      mint.toBase58(),
      displayForUnknownMint(mint, info.data[MINT_DECIMALS_OFFSET], new PublicKey(info.owner)),
    );
  });
  return out;
}
