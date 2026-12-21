# RipGuard EVM app

The Next.js frontend for [RipGuard](../../README.md) on EVM chains: ripguard.xyz and testnet.ripguard.xyz. It creates non-cancelable Sablier Lockup streams straight from the browser. RipGuard deploys no custody contracts.

Chains, Lockup addresses, and deposit tokens are defined in one place, `src/config/chains.ts`. To add a chain, add an entry there and check that its public RPCs allow CORS preflight.

## Local development

Use Node 22 (see the repo-level `.node-version`). Node 24 has caused SSR hydration issues in this app.

```bash
pnpm install
cp packages/app/.env.example packages/app/.env.local
pnpm --filter app dev
```

Then open <http://localhost:3000>.

## Environment

`NEXT_PUBLIC_*` values are baked in at build time, so changing one on Vercel does nothing until a redeploy.

- `NEXT_PUBLIC_CHAIN`: `base-sepolia` makes the testnet deployment default to Base Sepolia. Anything else defaults to Base.
- `NEXT_PUBLIC_SABLIER_LOCKUP`: optional Lockup address override, mainly for testnet.
- `NEXT_PUBLIC_USDC_ADDRESS`: optional USDC address override.
- `NEXT_PUBLIC_TREASURY_ADDRESS`: broker-fee recipient. The zero address disables the fee.
- `NEXT_PUBLIC_WC_PROJECT_ID`: WalletConnect project ID for RainbowKit.
- `NEXT_PUBLIC_RPC_URLS`: optional JSON object of keyed RPC URLs by chain ID, for example `{"8453":"https://..."}`. Prepended to each chain's public RPC list.

## Commands

```bash
pnpm --filter app test
pnpm --filter app exec tsc --noEmit
pnpm --filter app build
```

## Layout

- `src/app/`: landing, `/create`, `/vaults`.
- `src/config/`: chain registry, contracts, ABIs.
- `src/lib/`: schedule math (`schedule.ts`), vault discovery (`vaults.ts`), error mapping, SEO metadata helper (`seo.ts`).

For product context, fee policy, and security notes, see the repo-level [README](../../README.md).
