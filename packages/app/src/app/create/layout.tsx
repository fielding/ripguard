import type { Metadata } from "next";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Create Lock · RipGuard",
  description:
    "Lock your USDC or USDT into a time-locked vault. Pick a schedule, confirm, and your funds are locked in Sablier. Non-cancelable. Powered by Sablier v2.0.",
  shortDescription:
    "Lock your USDC or USDT into a time-locked vault. Pick a schedule, confirm, and your funds are locked in Sablier. Non-cancelable.",
  path: "/create",
});

export default function CreateLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
