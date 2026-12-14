import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Your Vaults · RipGuard",
  description:
    "View and claim from your time-locked USDC and USDT vaults. Track vesting progress, see claimable amounts, and withdraw when unlocked. Powered by Sablier v2.0.",
  shortDescription:
    "View and claim from your time-locked USDC and USDT vaults. Track vesting progress and withdraw when unlocked.",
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
