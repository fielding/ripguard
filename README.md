# RipGuard

The "cash this out, don't let me play" button. Lock stablecoins (or SOL on Solana) into a Sablier stream that pays you back on your own schedule, so the degen you're about to be can't undo the win you just had.

> Non-custodial. Non-cancelable. Enforced on-chain by [Sablier](https://sablier.com) v2.0 audited contracts. Not financial advice. DYOR.

**Live**

| Site | Chains | Deposit |
|---|---|---|
| [ripguard.xyz](https://ripguard.xyz) | Ethereum, Base, Arbitrum, Optimism, Polygon, Avalanche, BNB Chain | USDC, plus USDT where Tether issues it |
| [sol.ripguard.xyz](https://sol.ripguard.xyz) | Solana | SOL (wrapped to wSOL inside the lock), USDC, USDT |
| [testnet.ripguard.xyz](https://testnet.ripguard.xyz) | Base Sepolia | TestUSDC |
| [testnet.sol.ripguard.xyz](https://testnet.sol.ripguard.xyz) | Solana devnet | SOL, Circle devnet USDC |

## What is this

You hit a W. Your brain says "one more play." You know how this ends.

RipGuard drops your deposit into a non-cancelable [Sablier Lockup](https://docs.sablier.com) stream. Your past self sets the unlock schedule. Your future self claims it back on the clock. The degen in the middle begs, and the on-chain answer is no.

No admin keys. No upgrade path. No RipGuard custody. We deploy zero custom contracts, and the frontends call Sablier directly. If RipGuard the site disappears tomorrow, your lock keeps counting down on-chain and you can claim it through a block explorer or the Sablier app.

## How it works

1. **Pick an amount and a reload schedule.**
2. **Sign the lock.** One transaction. The funds route directly into Sablier's Lockup contract with the sender, recipient, and unlock schedule you chose. Non-cancelable. Non-transferable.
3. **Come back and claim.** Vaults show the live countdown and claimable amount. Claim when the schedule unlocks.

## Reloads

Six built-in presets plus custom:

| Preset | What it does |
|---|---|
| **Hourly Payouts (24h)** | Reload every hour for 24 hours |
| **Hourly Payouts (3d)** | Reload every hour for 3 days |
| **Hourly Payouts (1w)** | Reload every hour for 7 days |
| **Daily Payouts (1w)** | Reload once a day for 7 days |
| **Panic Lock (24h)** | Lock everything for 24 hours, one-shot unlock |
| **Panic Lock + Daily Payouts** | 1-day cliff, then daily reloads for 7 days |

Or build your own: pick a total window, a reload cadence, and optionally a waiting period before reloads start.

## Fees

0.5% on each lock, shown before you sign. No withdraw fees. No subscriptions. No yield cuts. No upside share.

- **EVM:** collected through Sablier's native broker mechanism and routed to the RipGuard treasury during stream creation.
- **Solana:** Sablier's Solana program has no broker argument, so the app adds a transfer to the treasury in the same transaction and locks the remainder.

## Architecture

**Zero custom contracts.** On EVM the frontend calls Sablier's Lockup contract directly (a Linear stream for lump-sum and cliff locks, a Tranched stream for hourly and daily reloads). On Solana it calls the SolSab/Sablier Lockup program. Every lock is a non-cancelable, non-transferable stream with the sender and recipient both set to the depositor.

**Contracts:** the Sablier Lockup address for each EVM chain, and the token addresses, live in [`packages/app/src/config/chains.ts`](packages/app/src/config/chains.ts). Solana's program ID is in [`packages/app-sol/src/config/solsab.ts`](packages/app-sol/src/config/solsab.ts) and its token mints in [`packages/app-sol/src/config/tokens.ts`](packages/app-sol/src/config/tokens.ts). Verify these on the explorer yourself before locking real size.

A few token details worth knowing:

- Tether doesn't issue USDT on Base, and Optimism has two unrelated USDT contracts, so neither offers USDT.
- On Arbitrum and Polygon, USDT is USDT0, Tether's cross-chain version. Wallets may show it as USD\u20ae0.
- On BNB Chain, USDC and USDT are Binance-Peg tokens with 18 decimals, custodied by Binance. Circle doesn't issue native USDC there.
- USDC and USDT issuers can freeze any account holding their token, on every chain, and that includes a locked stream. SOL has no issuer and can't be frozen.

`packages/contracts/` holds an unused `RipGuardRouter.sol` from an earlier iteration. It is not deployed and not called by any frontend.

## Stack

- **Frontends:** Next.js 16, React 19, Tailwind 4
- **EVM:** wagmi 2, viem 2, RainbowKit 2
- **Solana:** Solana wallet adapter, `@solana/web3.js`, SolSab/Sablier Lockup
- **Vault discovery (EVM):** Sablier Envio indexer, one query across all chains, with a fallback to stream IDs this device already knows
- **Monorepo:** pnpm workspaces. `packages/app` (EVM), `packages/app-sol` (Solana), `packages/contracts` (unused reference)

Each site is its own Vercel project. See [`CLAUDE.md`](CLAUDE.md) for how deploys are wired, and the package READMEs for per-app setup.

## Development

Requires Node 22 (see `.node-version`). Node 24 causes SSR hydration errors.

```bash
pnpm install
pnpm --filter app dev        # EVM app, http://localhost:3000
pnpm --filter app-sol dev    # Solana app, http://localhost:3001
```

Environment variables and per-app commands are documented in [`packages/app/README.md`](packages/app/README.md) and [`packages/app-sol/README.md`](packages/app-sol/README.md).

```bash
pnpm --filter app test
pnpm --filter app-sol test
```

## Security

RipGuard custodies nothing. Every lock is created directly in [Sablier's audited Lockup protocol](https://docs.sablier.com/contracts/v2/security), an immutable, non-upgradeable contract that has been multi-audited. The RipGuard frontends are a UI. We deploy no custom contracts, hold no admin keys, and have no path to pause, rug, or freeze your funds.

That said: smart contracts carry risk. Start with $5. Verify the Sablier Lockup contract yourself on the block explorer before committing real size. The presets are designed around real-session behavior, but they're opinions, not financial advice.

If you find a vulnerability in RipGuard itself, please report it by opening a GitHub issue or reaching out before public disclosure.

## Links

- [ripguard.xyz](https://ripguard.xyz) (EVM)
- [sol.ripguard.xyz](https://sol.ripguard.xyz) (Solana)
- [Sablier docs](https://docs.sablier.com)

## License

MIT
