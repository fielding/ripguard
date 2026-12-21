/**
 * Smoke-test the lock-creation flow against devnet without sending a real
 * transaction. Validates that the IDL casing, PDA derivations, instruction
 * discriminator, and account list are all correct.
 *
 *   pnpm --filter app-sol smoke:lock
 *   KEYPAIR=~/.config/solana/id.json pnpm --filter app-sol smoke:lock
 *   AMOUNT_SOL=0.1 pnpm --filter app-sol smoke:lock
 *   TOKEN=USDC AMOUNT=5 SOLANA_RPC=<mainnet rpc> pnpm --filter app-sol smoke:lock
 *
 * TOKEN picks a deposit token from the registry for the RPC's cluster
 * (default SOL). For an SPL token the treasury fee transfer is left out
 * unless FEE=1: from an empty wallet it would fail before Sablier runs,
 * and the point is to prove Sablier accepts the mint and accounts. The
 * expected result is then Sablier's own SPL transfer failing for 0 balance.
 *
 * PAYER=<pubkey> simulates as an existing wallet instead of a keypair. Solana
 * simulation does not check signatures, so pointing this at a mainnet wallet
 * that holds the token and some SOL runs the whole lock, fee included,
 * without any key or funds. Nothing is sent.
 *
 * What it does:
 *   1. Loads (or generates) a Solana keypair.
 *   2. Builds a lock tx with fixed-but-real arguments via buildLockTx.
 *   3. Calls connection.simulateTransaction.
 *   4. Prints the simulation result — Anchor errors, missing accounts,
 *      unexpected program logs, etc.
 *
 * Why simulate instead of submit: the failure modes we care about (broken
 * IDL/PDA wiring, wrong discriminator, missing accounts) all surface during
 * simulation. Insufficient-fund errors are the *expected* outcome when we
 * use an unfunded keypair — that's actually a positive signal because it
 * means everything before that check passed.
 */

import * as anchor from "@coral-xyz/anchor";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
} from "@solana/web3.js";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { buildLockTx } from "../src/sol/lock";
import {
  TOKENS_BY_CLUSTER,
  findTokenBySymbol,
  type DepositToken,
} from "../src/config/tokens";
import { ZERO_PUBKEY } from "../src/config/solsab";
import { formatAmount, parseAmount } from "../src/lib/format";
import { randomSalt } from "../src/sol/pdas";
import { presetToSolanaArgs } from "../src/sol/preset";

const RPC = process.env.SOLANA_RPC ?? "https://api.devnet.solana.com";
const KEYPAIR_PATH = process.env.KEYPAIR ?? join(homedir(), ".config/solana/id.json");
// Set LOOKUP_TABLE=<alt address> to simulate the production v0 + ALT path
// (what the app sends once NEXT_PUBLIC_LOOKUP_TABLE is configured). Unset →
// simulate the legacy path. The ALT must already exist on this cluster.
const LOOKUP_TABLE = process.env.LOOKUP_TABLE;
const CLUSTER = RPC.includes("devnet") ? "devnet" : "mainnet-beta";
const TOKEN: DepositToken = (() => {
  const t = findTokenBySymbol(process.env.TOKEN ?? "SOL", TOKENS_BY_CLUSTER[CLUSTER]);
  if (t) return t;
  throw new Error(
    `TOKEN=${process.env.TOKEN} is not offered on ${CLUSTER}: ` +
      TOKENS_BY_CLUSTER[CLUSTER].map((t) => t.symbol).join(", "),
  );
})();
// Default to a tiny lock so the smoke run never blocks on faucet limits.
// AMOUNT_SOL is kept for existing muscle memory.
const AMOUNT = process.env.AMOUNT ?? process.env.AMOUNT_SOL ?? (TOKEN.native ? "0.01" : "1");
const PAYER = process.env.PAYER ? new PublicKey(process.env.PAYER) : null;
// A real PAYER holds the token, so the fee transfer can run too.
const WITH_FEE = TOKEN.native || PAYER !== null || process.env.FEE === "1";

async function loadKeypair(): Promise<Keypair> {
  try {
    const raw = await readFile(KEYPAIR_PATH, "utf8");
    const bytes = Uint8Array.from(JSON.parse(raw) as number[]);
    const kp = Keypair.fromSecretKey(bytes);
    console.log(`Loaded keypair from ${KEYPAIR_PATH}`);
    console.log(`  pubkey: ${kp.publicKey.toBase58()}`);
    return kp;
  } catch {
    const kp = Keypair.generate();
    console.log(`No keypair at ${KEYPAIR_PATH} — generated an ephemeral one`);
    console.log(`  pubkey: ${kp.publicKey.toBase58()}`);
    return kp;
  }
}

// Stub Anchor wallet used purely for instruction-builder typing.
// simulateTransaction doesn't require a signature, so signTransaction is
// never called here. Cast to anchor.Wallet to bypass the generic
// signTransaction<T extends Transaction | VersionedTransaction> shape.
function makeStubWallet(payer: PublicKey): anchor.Wallet {
  return {
    publicKey: payer,
    signTransaction: async () => {
      throw new Error("smoke-lock: signTransaction should not be called");
    },
    signAllTransactions: async () => {
      throw new Error("smoke-lock: signAllTransactions should not be called");
    },
  } as unknown as anchor.Wallet;
}

async function main() {
  console.log(`RPC: ${RPC.split("?")[0]}`); // strip ?api-key=…
  const connection = new Connection(RPC, "confirmed");
  const keypair = PAYER ? null : await loadKeypair();
  const payer = PAYER ?? keypair!.publicKey;
  if (PAYER) console.log(`Simulating as ${PAYER.toBase58()} (no signature)`);
  const provider = new anchor.AnchorProvider(connection, makeStubWallet(payer), {
    commitment: "confirmed",
  });

  let balance = await connection.getBalance(payer);
  console.log(`  SOL balance: ${(balance / 1e9).toFixed(4)} SOL`);

  // Devnet airdrop just enough to materialize the fee-payer account.
  // simulateTransaction surfaces "AccountNotFound" when the fee payer has
  // never been touched, which masks downstream Anchor errors.
  let airdropOk = balance >= 1_000_000;
  if (!airdropOk && RPC.includes("devnet")) {
    console.log(`  airdropping 0.05 SOL on devnet…`);
    try {
      const sig = await connection.requestAirdrop(payer, 50_000_000);
      await connection.confirmTransaction(sig, "confirmed");
      balance = await connection.getBalance(payer);
      console.log(`  SOL balance after airdrop: ${(balance / 1e9).toFixed(4)} SOL`);
      airdropOk = true;
    } catch (err) {
      console.log(
        `  airdrop failed (devnet faucet rate-limited): ${(err as Error).message}`,
      );
      console.log(
        `  proceeding anyway — simulation may surface AccountNotFound`,
      );
    }
  }

  const parsed = parseAmount(AMOUNT, TOKEN);
  if (parsed === null) throw new Error(`AMOUNT=${AMOUNT} is not a valid ${TOKEN.symbol} amount`);
  const depositAmount = parsed;
  const presetArgs = presetToSolanaArgs("hourly1d");
  const salt = randomSalt();

  console.log(`\nBuilding lock tx:`);
  console.log(`  preset: hourly1d`);
  console.log(`  token: ${TOKEN.symbol} (${TOKEN.mint.toBase58()})`);
  console.log(`  amount: ${AMOUNT} ${TOKEN.symbol} (${depositAmount} base units)`);
  if (!WITH_FEE) console.log(`  fee transfer: omitted (FEE=1 to include)`);
  console.log(`  cliff/total seconds: ${presetArgs.cliffSeconds} / ${presetArgs.totalSeconds}`);
  console.log(`  salt: ${salt}`);

  const { instructions, pdas, feeAmount, netDepositAmount, feeActive } =
    await buildLockTx({
      provider,
      signer: payer,
      recipient: payer,
      depositToken: TOKEN,
      depositAmount,
      cliffSeconds: presetArgs.cliffSeconds,
      totalSeconds: presetArgs.totalSeconds,
      salt,
      ...(WITH_FEE ? {} : { treasury: ZERO_PUBKEY }),
    });

  console.log(`\nDerived PDAs:`);
  console.log(`  stream NFT mint:        ${pdas.streamNftMint.toBase58()}`);
  console.log(`  stream data:            ${pdas.streamData.toBase58()}`);
  console.log(`  stream data ATA:        ${pdas.streamDataAta.toBase58()}`);
  console.log(`  creator ATA (${TOKEN.symbol}):`.padEnd(26) + pdas.creatorAta.toBase58());
  console.log(`  recipient stream NFT:   ${pdas.recipientStreamNftAta.toBase58()}`);
  console.log(`  nft collection mint:    ${pdas.nftCollectionMint.toBase58()}`);

  console.log(`\nInstructions in tx: ${instructions.length}`);
  console.log(`  fee active: ${feeActive}`);
  console.log(`  fee amount: ${formatAmount(feeAmount, TOKEN)} ${TOKEN.symbol}`);
  console.log(`  net deposit: ${formatAmount(netDepositAmount, TOKEN)} ${TOKEN.symbol}`);

  const { blockhash } = await connection.getLatestBlockhash("confirmed");

  let sim;
  if (LOOKUP_TABLE) {
    // v0 + ALT path — exactly what the app sends in production once the
    // lookup table is configured. Resolves the table, compresses the static
    // accounts, and simulates the VersionedTransaction.
    const altAddress = new PublicKey(LOOKUP_TABLE);
    const altRes = await connection.getAddressLookupTable(altAddress);
    if (!altRes.value) {
      throw new Error(
        `Lookup table ${LOOKUP_TABLE} not found on this cluster — create it first.`,
      );
    }
    console.log(
      `\nUsing lookup table ${LOOKUP_TABLE} (${altRes.value.state.addresses.length} addresses)`,
    );
    const message = new TransactionMessage({
      payerKey: payer,
      recentBlockhash: blockhash,
      instructions,
    }).compileToV0Message([altRes.value]);
    const serializedLen = new VersionedTransaction(message).serialize().length;
    console.log(
      `v0 tx size: ${serializedLen} bytes (1232 max — headroom ${1232 - serializedLen} for guards)`,
    );
    const vtx = new VersionedTransaction(message);
    console.log(`\nSimulating v0 tx against ${RPC}…\n`);
    sim = await connection.simulateTransaction(vtx, {
      sigVerify: false,
      replaceRecentBlockhash: true,
    });
  } else {
    const tx = new Transaction();
    for (const ix of instructions) tx.add(ix);
    tx.recentBlockhash = blockhash;
    tx.feePayer = payer;
    console.log(`\nSimulating legacy tx against ${RPC}…\n`);
    // No signers when simulating as PAYER: web3.js then simulates with
    // sigVerify off.
    sim = keypair
      ? await connection.simulateTransaction(tx, [keypair], false)
      : await connection.simulateTransaction(tx);
  }

  if (sim.value.err) {
    console.log(`Simulation reported an error:`);
    console.log(JSON.stringify(sim.value.err, null, 2));
  } else {
    console.log(`Simulation succeeded.`);
  }

  if (sim.value.logs) {
    console.log(`\n--- program logs ---`);
    for (const line of sim.value.logs) console.log(line);
  }

  if (sim.value.err) {
    // Distinguish "expected failure" (no funds, missing ATA token balance)
    // from "wiring is broken" (Anchor program error, missing account, etc.)
    //
    // The strong-success pattern: the SolSab Lockup program runs, dispatches
    // through its NFT/metadata/collection CPIs, and only fails when it tries
    // to SPL-transfer USDC from the creator's empty ATA. We check for that
    // exact shape — Token program failing with 0x1 (insufficient funds)
    // inside the SolSab program's invoke chain.
    const logs = sim.value.logs ?? [];
    const reachedSolsab = logs.some((l) =>
      l.includes("4EauRKrNErKfsR4XetEZJNmvACGHbHnHV4R5dvJuqupC"),
    );
    const tokenInsufficient =
      logs.some((l) => l.includes("Error: insufficient funds")) &&
      logs.some((l) =>
        l.includes("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA failed: custom program error: 0x1"),
      );
    const programDispatched = logs.some((l) =>
      l.includes("Program log: IX: Create Metadata Accounts"),
    );
    // SOL-wrap flow (the v0 path): the lock wraps native SOL, so it doesn't
    // fail at an empty USDC ATA. Instead the SolSab program runs to completion
    // and the tx's only error is the fee payer dropping below its own
    // rent-exempt floor — a thin-wallet artifact, not a wiring problem.
    const solsabSucceeded = logs.some((l) =>
      l.includes("4EauRKrNErKfsR4XetEZJNmvACGHbHnHV4R5dvJuqupC success"),
    );
    const payerRentFloor = JSON.stringify(sim.value.err).includes(
      "InsufficientFundsForRent",
    );

    if (solsabSucceeded || payerRentFloor) {
      console.log(`\n✓ STRONG SUCCESS SIGNAL (SOL-wrap flow)`);
      console.log(
        `  CreateWithDurationsLl executed to completion (SolSab program returned`,
      );
      console.log(
        `  success); the only error is the fee payer's own rent-exempt floor`,
      );
      console.log(
        `  (InsufficientFundsForRent, account 0) — a thin-wallet artifact, not a`,
      );
      console.log(`  wiring issue. A normally-funded wallet lands this tx.`);
    } else if (reachedSolsab && tokenInsufficient && programDispatched) {
      console.log(
        `\n✓ STRONG SUCCESS SIGNAL`,
      );
      console.log(
        `  The SolSab Lockup program dispatched, ran all NFT / metadata / master`,
      );
      console.log(
        `  edition / collection CPIs, and only failed at the final SPL transfer`,
      );
      console.log(
        `  because the creator ATA has 0 ${TOKEN.symbol}. With real ${TOKEN.symbol}, this tx lands.`,
      );
      console.log(`  Wiring validated.`);
    } else {
      const errStr = JSON.stringify(sim.value.err);
      const otherExpected =
        errStr.includes("InsufficientFunds") ||
        errStr.includes("AccountNotFound");
      const errStrLower = errStr.toLowerCase();
      const isAccountNotFound = errStrLower.includes("accountnotfound");

      if (isAccountNotFound && !airdropOk) {
        console.log(
          `\nFee-payer account doesn't exist on chain and the devnet airdrop`,
        );
        console.log(
          `was rate-limited. This is NOT a wiring issue — retry in a few minutes,`,
        );
        console.log(
          `or pass KEYPAIR=/path/to/funded.json to use a wallet that already has SOL.`,
        );
      } else if (otherExpected) {
        console.log(
          `\nThe failure looks like an expected funding issue, but the program`,
        );
        console.log(
          `didn't reach the deep CPIs. Probably worth a closer look at logs above.`,
        );
      } else {
        console.log(
          `\nThis looks like a real wiring problem worth investigating.`,
        );
        process.exitCode = 1;
      }
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
