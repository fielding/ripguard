import type { MetadataRoute } from "next";
import { IS_TESTNET } from "@/config/solsab";

const siteUrl = IS_TESTNET
  ? "https://testnet.sol.ripguard.xyz"
  : "https://sol.ripguard.xyz";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteUrl,
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: `${siteUrl}/create`,
      changeFrequency: "weekly",
      priority: 0.8,
    },
  ];
}
