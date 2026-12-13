import type { Metadata } from "next";

/**
 * Per-route metadata. Next.js replaces (not merges) a parent's `alternates`,
 * `openGraph` and `twitter` objects once a child sets its own, so each route
 * has to restate the canonical URL and the share images, or it inherits the
 * homepage's canonical and loses og:image.
 */
export function pageMetadata({
  title,
  description,
  shortDescription,
  path,
  noindex = false,
}: {
  title: string;
  description: string;
  /** Trimmed copy for share cards; defaults to `description`. */
  shortDescription?: string;
  path: string;
  /** Wallet-gated pages have no public content worth indexing. */
  noindex?: boolean;
}): Metadata {
  const cardDescription = shortDescription ?? description;
  return {
    title,
    description,
    alternates: { canonical: path },
    ...(noindex && { robots: { index: false, follow: true } }),
    openGraph: {
      title,
      description: cardDescription,
      type: "website",
      url: path,
      images: ["/opengraph-image"],
    },
    twitter: {
      card: "summary_large_image",
      site: "@ripguardxyz",
      title,
      description: cardDescription,
      images: ["/twitter-image"],
    },
  };
}
