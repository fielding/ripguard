import type { Metadata } from "next";
import { IS_TESTNET } from "@/config/solsab";
import { getSiteTitle } from "@/content/brand";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: getSiteTitle({ testnet: IS_TESTNET, pageTitle: "Your Vaults" }),
  description:
    "View and claim from your time-locked SOL and stablecoin vaults on Solana. Track vesting progress, see claimable amounts, and withdraw when unlocked.",
  shortDescription:
    "View and claim from your time-locked SOL and stablecoin vaults on Solana. Track vesting progress and withdraw when unlocked.",
  path: "/vaults",
  noindex: true,
});

export default function VaultsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
