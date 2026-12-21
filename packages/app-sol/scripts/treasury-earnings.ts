/**
 * Lifetime treasury earnings on Solana — paginates Helius's enhanced
 * transactions endpoint for the treasury wallet, then sums transfers in/out
 * per deposit token. The TS-skim broker fee is a transfer of the deposit
 * token (wSOL for SOL locks, the stablecoin itself otherwise) from the user
 * to the treasury, so summing inbound transfers per mint captures lifetime
 * revenue.
 *
 *   pnpm earnings              → uses NEXT_PUBLIC_TREASURY_PUBKEY
 *   pnpm earnings <pubkey>     → any Solana wallet
 *
 * Why query the *owner* (not the wSOL ATA)?
 *   Helius's `/v0/addresses/{addr}/transactions` filters on top-level
 *   account participation. The owner is a top-level participant in every
 *   create/sweep tx; the ATA is a token account that may not be flagged
 *   as a "participant" by Helius's heuristic. Owner queries return more
 *   complete history, and we filter the transfers by mint ourselves.
 *
 * Helius enhanced API requires an API key. We pull it out of the same
 * RPC URL the app uses (NEXT_PUBLIC_SOLANA_RPC). If you're running
 * against devnet, this script will report zero — Helius enhanced API
 * is mainnet-only.
 */
import { TREASURY_PUBKEY, RPC_URL, NETWORK, ZERO_PUBKEY } from "../src/config/solsab";
import { DEPOSIT_TOKENS } from "../src/config/tokens";
import { PublicKey } from "@solana/web3.js";

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const c = {
  cyan: useColor ? "\x1b[36m" : "",
  yellow: useColor ? "\x1b[33m" : "",
  green: useColor ? "\x1b[32m" : "",
  red: useColor ? "\x1b[31m" : "",
  bold: useColor ? "\x1b[1m" : "",
  dim: useColor ? "\x1b[2m" : "",
  reset: useColor ? "\x1b[0m" : "",
};

type TokenTransfer = {
  fromUserAccount?: string;
  toUserAccount?: string;
  mint?: string;
  // Helius normalizes amounts to the token's native unit (SOL, not lamports).
  tokenAmount: number;
};

type EnhancedTx = {
  signature: string;
  type: string;
  fee: number;
  timestamp: number;
  source?: string;
  description?: string;
  tokenTransfers?: TokenTransfer[];
};

function extractApiKey(rpcUrl: string): string | null {
  try {
    const url = new URL(rpcUrl);
    return url.searchParams.get("api-key");
  } catch {
    return null;
  }
}

async function fetchPage(treasury: PublicKey, apiKey: string, before?: string): Promise<EnhancedTx[]> {
  const u = new URL(`https://api.helius.xyz/v0/addresses/${treasury.toBase58()}/transactions`);
  u.searchParams.set("api-key", apiKey);
  u.searchParams.set("limit", "100");
  if (before) u.searchParams.set("before", before);
  const res = await fetch(u, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`Helius HTTP ${res.status} ${res.statusText}`);
  const json = await res.json();
  if (!Array.isArray(json)) {
    throw new Error(`unexpected response shape: ${JSON.stringify(json).slice(0, 200)}`);
  }
  return json as EnhancedTx[];
}

async function main() {
  const argv = process.argv.slice(2);
  const target = argv[0] ? new PublicKey(argv[0]) : TREASURY_PUBKEY;

  if (target.equals(ZERO_PUBKEY)) {
    console.error(
      `\n${c.yellow}No treasury configured.${c.reset} Set NEXT_PUBLIC_TREASURY_PUBKEY in your env\nor pass an address as the first argument.\n`,
    );
    process.exit(1);
  }

  if (NETWORK !== "mainnet-beta") {
    console.error(
      `\n${c.yellow}NETWORK=${NETWORK}.${c.reset} Helius enhanced API is mainnet-only — switch NEXT_PUBLIC_SOLANA_NETWORK.\n`,
    );
    process.exit(1);
  }

  const apiKey = extractApiKey(RPC_URL);
  if (!apiKey) {
    console.error(
      `\n${c.red}Could not extract an api-key from NEXT_PUBLIC_SOLANA_RPC.${c.reset}\nThis script needs Helius's enhanced API; set a Helius RPC URL with ?api-key=... in your env.\n`,
    );
    process.exit(1);
  }

  console.log(`\n  ${c.bold}Address${c.reset}  ${target.toBase58()}`);
  console.log(`  ${c.dim}Network  ${NETWORK}${c.reset}\n`);

  // Paginate. Helius returns up to 100 per page, walks backward via `before`.
  let before: string | undefined;
  let totalTxs = 0;
  const all: EnhancedTx[] = [];
  // Hard cap so a runaway address can't drain the day's API quota.
  for (let page = 0; page < 50; page++) {
    const batch = await fetchPage(target, apiKey, before);
    if (batch.length === 0) break;
    all.push(...batch);
    totalTxs += batch.length;
    if (batch.length < 100) break;
    before = batch[batch.length - 1].signature;
  }

  console.log(`  ${c.dim}Scanned ${totalTxs} txs touching the treasury.${c.reset}`);

  const treasuryStr = target.toBase58();
  // Fees land in the deposit token: wSOL for SOL locks, the stablecoin
  // itself for stablecoin locks. Each token is summed and printed on its
  // own; mixing them into one number would be meaningless.
  for (const token of DEPOSIT_TOKENS) {
    const mint = token.mint.toBase58(); // wSOL mint for SOL
    // Helius hands us tokenAmount as a float in whole tokens. Convert back to
    // base units for exact accumulation, then format on the way out.
    const toUnits = (amount: number): bigint =>
      BigInt(Math.round(amount * 10 ** token.decimals));

    let inbound = 0n;
    let inboundCount = 0;
    let outbound = 0n;
    let outboundCount = 0;
    let firstIn: number | undefined;

    for (const tx of all) {
      for (const t of tx.tokenTransfers ?? []) {
        if (t.mint !== mint) continue;
        if (t.toUserAccount === treasuryStr) {
          inbound += toUnits(t.tokenAmount);
          inboundCount += 1;
          if (firstIn === undefined || tx.timestamp < firstIn) firstIn = tx.timestamp;
        }
        if (t.fromUserAccount === treasuryStr) {
          outbound += toUnits(t.tokenAmount);
          outboundCount += 1;
        }
      }
    }

    const fmt = (units: bigint): string => {
      const scale = 10n ** BigInt(token.decimals);
      const neg = units < 0n;
      const abs = neg ? -units : units;
      const frac = (abs % scale).toString().padStart(token.decimals, "0").slice(0, 6);
      return `${neg ? "-" : ""}${abs / scale}.${frac}`;
    };
    const unit = token.native ? "SOL" : token.symbol;
    const held = token.native ? "wSOL" : token.symbol;

    const inLine = inboundCount > 0 ? c.green + c.bold : c.dim;
    const outLine = outboundCount > 0 ? c.yellow : c.dim;

    console.log("");
    console.log(`  ${c.bold}${token.symbol}${c.reset}`);
    console.log(
      `  ${inLine}Broker fees in${c.reset}    ${fmt(inbound).padStart(14)} ${unit}  ${c.dim}(${inboundCount} transfers)${c.reset}`,
    );
    console.log(
      `  ${outLine}Sweeps out${c.reset}        ${fmt(outbound).padStart(14)} ${unit}  ${c.dim}(${outboundCount} transfers)${c.reset}`,
    );
    console.log(`  ${c.dim}──────────────────────────────────────────${c.reset}`);
    console.log(
      `  ${c.bold}Net ${held}${c.reset}`.padEnd(useColor ? 26 : 18) +
        `${fmt(inbound - outbound).padStart(14)} ${unit}  ${c.dim}(should ≈ current balance)${c.reset}`,
    );
    if (firstIn !== undefined) {
      const d = new Date(firstIn * 1000).toISOString().slice(0, 10);
      console.log(`  ${c.dim}First broker fee: ${d}${c.reset}`);
    }
  }
  console.log("");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
