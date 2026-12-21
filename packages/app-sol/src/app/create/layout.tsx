import type { Metadata } from "next";
import { IS_TESTNET } from "@/config/solsab";
import { getSiteTitle } from "@/content/brand";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: getSiteTitle({ testnet: IS_TESTNET, pageTitle: "Create Lock" }),
  description:
    "Lock SOL, USDC or USDT into a time-locked vault on Solana. Pick a schedule, sign once, and your funds are locked in Sablier. Non-cancelable.",
  shortDescription:
    "Lock SOL, USDC or USDT into a time-locked vault on Solana. Pick a schedule, sign once, and your funds are locked in Sablier. Non-cancelable.",
  path: "/create",
});

export default function CreateLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
