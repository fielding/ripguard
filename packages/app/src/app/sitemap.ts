import type { MetadataRoute } from "next";
import { IS_TESTNET } from "@/config/contracts";

const siteUrl = IS_TESTNET
  ? "https://testnet.ripguard.xyz"
  : "https://ripguard.xyz";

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
