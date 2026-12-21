# Plan: stablecoin locks on sol.ripguard.xyz

Status: proposed, 2026-12. Nothing here is built yet.

## Goal

Let people lock USDC and USDT on the Solana app, alongside SOL. SOL has been
volatile and users want to vault in stables. Existing SOL locks and links keep
working unchanged.

## Decisions

| Question | Decision |
|---|---|
| Which tokens | SOL (existing), USDC, USDT |
| Default token | SOL, unless `?token=` is set or the user picked another last time |
| Verification | Unit tests plus the simulate-only smoke script, then a small live lock per token. No local-validator harness. |
| Rollout | Two PRs: a no-behaviour-change refactor, then the feature |

Default token is the one open product call. The feature exists because people
want stables right now, so defaulting to USDC is defensible. It is one line in
the registry either way.

## Facts this plan relies on (checked 2026-12)

- `buildLockTx` (`src/sol/lock.ts`) already takes any `depositTokenMint`. The
  non-SOL path (ATA create, fee transfer to treasury, Sablier create) is the
  original USDC code. Only the wrap and close steps are SOL-specific.
- Mainnet mints, read from chain:
  - USDC `EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v`, 6 decimals, classic Token program
  - USDT `Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB`, 6 decimals, classic Token program
  - Both have a freeze authority (the issuer).
- Devnet has Circle USDC `4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`
  (6 decimals). There is no canonical devnet USDT, so devnet offers SOL and
  USDC only.
- `LOCK_HEADROOM_LAMPORTS` (~0.027 SOL) is rent for the accounts every lock
  creates (stream NFT mint, stream-data PDA, Metaplex metadata, ATAs). It is
  needed for stablecoin locks too.
- `withdraw.ts` creates the recipient token account before a claim only for
  wSOL, and the program does not create it.
- Vault discovery returns every stream for the sender, whatever the mint, and
  the vaults page labels all of them "SOL" with 9 decimals.
- The lookup table (`scripts/create-lookup-table.ts`) holds `WSOL_MINT` and the
  treasury's wSOL ATA. Stablecoin mints and treasury ATAs are not in it.
- `trackLockCreated` logs `amountUsd: Number(formatSol(amount))`, which is a
  SOL amount in a dollar field.
- The EVM app already has the shapes to copy: a `DepositToken` type and
  `tokens` list in `packages/app/src/config/chains.ts`, a `?token=` param, and
  per-token notes.

## PR 1: refactor, SOL only, no behaviour change

The point is to make the risky diff in PR 2 small. After this PR the app still
offers only SOL and every screen reads the same.

1. **Token registry** in `src/config/tokens.ts`.
   - `DepositToken = { symbol, mint, decimals, tokenProgram, native: boolean, note? }`
   - One list per cluster. PR 1 ships it with SOL only.
   - `findTokenByMint(mint)` returns the token or `null`.
   - `tokenProgram` is explicit so a Token-2022 mint cannot be added by
     accident. Everything today hardcodes `TOKEN_PROGRAM_ID`.
   - `WSOL_MINT`, `SOL_DECIMALS`, `DEPOSIT_TOKEN_LABEL` in `solsab.ts` go away
     or become derived from the registry.
2. **Amounts carry their token.** Replace `parseSolAmount` / `formatSol` in
   `src/lib/format.ts` with `parseAmount(input, token)` and
   `formatAmount(units, token)`. Lamport-only helpers (rent, headroom,
   `SolUsdAmount`) keep a separate, clearly named SOL formatter. The aim is
   that adding lamports to USDC units does not type-check.
3. **Split the balance check** in `src/app/create/page.tsx`.
   - Rent check: SOL balance >= headroom. Always applies.
   - Deposit check: token balance >= amount.
   - For SOL the two combine into today's `amount + headroom <= solBalance`.
   - Max button: SOL keeps `balance - headroom`. (For SPL tokens in PR 2 it is
     the full token balance, since the fee comes out of the deposit.)
4. **Per-stream token on `/vaults` and `ShareCard`.** Look up each stream's
   `depositedTokenMint` in the registry. Unknown mint: read decimals from the
   mint account and label it with a shortened mint address. Claim still works.
5. **`withdraw.ts`**: create the recipient ATA idempotently for every mint.
   Keep the close-and-unwrap step for wSOL only.
6. **Analytics**: `amountUsd` goes through `useSolUsdRate` for SOL. Add a
   `token` field to the event.
7. Tests: update `format.test.ts`, `lock.test.ts`, `withdraw.test.ts`,
   `vault-math.test.ts` for the new signatures. Add cases for a 6-decimal
   token to the format tests now, so PR 2 does not touch them.

Done when: `pnpm --filter app-sol test`, `tsc --noEmit`, `eslint`, and a
Vercel-style build pass, and `/create` and `/vaults` render the same as before
on devnet.

## PR 2: add USDC and USDT

1. **Registry**: add USDC and USDT on mainnet, USDC on devnet. USDT gets no
   devnet entry.
2. **Token selector** on `/create`, modelled on the EVM app.
   - `?token=usdc` selects it. Persist the last choice in localStorage.
   - Selecting an SPL token hides the wSOL wrap/unwrap panel and the SOL-USD
     estimate on the amount (a stablecoin amount is its own dollar value).
   - Amount input accepts 6 decimals for stables, 9 for SOL.
   - Errors name the right asset: "not enough USDC" versus "not enough SOL for
     network rent (about 0.027 SOL)".
3. **Lock call**: pass `depositTokenMint` from the selected token. No change to
   `lock.ts` beyond taking `tokenProgram` from the registry.
4. **Presets and minimums**: check `src/lib/schedule.ts` and `src/sol/preset.ts`
   for any minimum-amount or dust rule expressed in lamports and make it
   per-token.
5. **Copy**
   - Landing page (`src/app/page.tsx`) says "USDC" in about six places today,
     which is wrong for a SOL-only app. Rewrite to "SOL or stablecoins".
   - SEO strings in `src/content/brand.ts` and the `/create`, `/vaults`
     layouts. PR #37 sets these to "SOL"; merge #37 first, then change them
     here.
   - The "no path to freeze your funds" claim needs a qualifier for stables:
     RipGuard and Sablier cannot freeze a lock, the token issuer can freeze
     any USDC or USDT account. Use the registry `note` field, as the EVM app
     does for USDT0 and Binance-Peg.
   - Root `README.md` and `packages/app-sol/README.md`.
6. **Scripts**
   - `smoke-lock.ts`: accept a `TOKEN` env var and simulate a lock per token
     against mainnet. With an unfunded key the expected result is an
     insufficient-funds error after all account wiring has passed.
   - `treasury-balances.ts` and `treasury-earnings.ts`: report per token, not
     wSOL only.
   - `create-lookup-table.ts`: add a mode that extends the existing table with
     the two mints and the treasury's two ATAs.
7. Tests: `lock.test.ts` cases for an SPL mint (no wrap, no close, fee
   transfer in token units, 6-decimal fee math), token selection from the URL
   param, and the two-part balance check.

## Operations, in order

These need the treasury or table-authority keypair, so they are manual.

1. Create the treasury's USDC and USDT token accounts. Otherwise the first
   user of each token pays about 0.002 SOL of rent for it.
2. Extend the lookup table with the two mints and two treasury ATAs. A
   stablecoin lock has fewer instructions than a SOL lock, so it likely fits
   without this, but the table is what leaves room for wallet guard
   instructions.
3. Merge PR 2. `NEXT_PUBLIC_*` values bake at build time, so any env change
   needs a redeploy.
4. Fast-forward the testnet branch: `git push origin origin/main:testnet`.

## Live verification

Run on mainnet with about $2 per token, on the shortest preset.

- [ ] USDC lock: wallet prompt shows the right amount, one signature
- [ ] USDC lock appears on `/vaults` labelled USDC with the right amount
- [ ] 0.5% fee arrived in the treasury's USDC account
- [ ] USDC claim pays out as USDC
- [ ] Same four checks for USDT
- [ ] A SOL lock and claim still work, including the auto-unwrap
- [ ] An existing SOL vault from before the change still displays correctly
- [ ] Wallet with USDC but under 0.027 SOL gets the rent message, not a
      preflight error

## Risks

- **Mixed units.** The create page is about 1,300 lines written for one
  9-decimal asset. PR 1 exists to remove this risk before the feature lands.
- **USDT is untested until the live lock.** It has no devnet mint. It shares
  every code path with USDC and differs only by mint address, which was read
  from chain.
- **Closed token account before claim.** Covered by the `withdraw.ts` change
  in PR 1.

## Out of scope

- Token-2022 stables (PYUSD, USDG). The registry field makes them possible
  later; the PDA and instruction wiring would need a second token program.
- Auto-swap between SOL and stables.
- Changing the default token on the EVM app.
