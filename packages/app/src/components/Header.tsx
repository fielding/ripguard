"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import Link from "next/link";
import { usePathname } from "next/navigation";

type NavLink = { href: string; label: string; hash?: boolean };

const APP_NAV_LINKS: NavLink[] = [
  { href: "/create", label: "Create" },
  { href: "/vaults", label: "Vaults" },
];

const HOME_NAV_LINKS: NavLink[] = [
  { href: "#how-it-works", label: "How it works", hash: true },
  { href: "#trust", label: "Trust", hash: true },
  { href: "/vaults", label: "Vaults" },
];

function NavItems({
  links,
  pathname,
  padding,
}: {
  links: NavLink[];
  pathname: string;
  padding: string;
}) {
  return (
    <>
      {links.map((link) => {
        const isActive = !link.hash && pathname === link.href;
        const className = `nav-link inline-flex items-center min-h-[2.75rem] ${padding} transition-colors ${
          isActive ? "text-cyan" : "text-muted hover:text-foreground"
        }`;
        return link.hash ? (
          <a key={link.href} href={link.href} className={className}>
            {link.label}
          </a>
        ) : (
          <Link key={link.href} href={link.href} className={className}>
            {link.label}
          </Link>
        );
      })}
    </>
  );
}

export function Header() {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const navLinks = isHome ? HOME_NAV_LINKS : APP_NAV_LINKS;
  // Narrow layouts only have room for a couple of links; page links beat
  // in-page anchors so Vaults is always one tap away for returning users.
  const compactLinks = navLinks.filter((link) => !link.hash);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-background/85 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-5">
        {/* TODO(logo): when the proper RipGuard lock mark exists, render
            it here at 32px, left of the wordmark. Wordmark stands alone
            until then — keeps the perceived quality high relative to a
            placeholder SVG. */}
        <Link
          href="/"
          className="flex items-baseline gap-0 shrink-0 focus-visible:outline-2 focus-visible:outline-cyan focus-visible:outline-offset-4 focus-visible:rounded"
          aria-label="RipGuard home"
        >
          {/* Header wordmark renders ALL CAPS at 20px (text-xl). That
              size sits in the "mid caps" tracking band — 0 to 0.02em.
              tracking-[0.01em] keeps the bunker tightness without
              crashing R/I or P/G. The .brand-wordmark utility is
              reserved for the larger display contexts (hero, etc.). */}
          <span className="font-display text-lg sm:text-xl uppercase tracking-[0.01em] leading-none">
            RIP<span className="text-cyan ml-[0.02em]">GUARD</span>
          </span>
        </Link>

        {/* Desktop nav */}
        <nav className="hidden md:flex items-center gap-2 absolute left-1/2 -translate-x-1/2">
          <NavItems links={navLinks} pathname={pathname} padding="px-4" />
        </nav>

        {/* Right side: tablet mini-nav + CTA. Below sm the wordmark +
            ConnectButton saturate this row, so phones get the nav row
            under the bar instead. */}
        <div className="flex items-center gap-2 shrink-0 min-w-0">
          <nav className="hidden sm:flex md:hidden items-center">
            <NavItems links={compactLinks} pathname={pathname} padding="px-2" />
          </nav>
          {isHome ? (
            <Link
              href="/create"
              className="btn-primary !min-h-[2.5rem] !py-2 !px-4 !text-[0.8125rem] !font-semibold sm:!min-h-[2.75rem] sm:!py-2.5 sm:!px-5"
            >
              Create a Lock
            </Link>
          ) : (
            // RainbowKit accepts breakpoint-shaped props that toggle at
            // its internal 768px breakpoint. We keep the chain icon on
            // smallScreen too — it's tiny and load-bearing: a user
            // whose wallet auto-switched to a chain other than the one
            // they meant to be on will see zero vaults with no other
            // signal that the chain changed. (Earlier we hid it for
            // gutter space; that caused a real "vault vanished"
            // support hit.) Account label shortens on smallScreen, no
            // balance.
            <ConnectButton
              chainStatus={{ smallScreen: "icon", largeScreen: "icon" }}
              accountStatus={{ smallScreen: "address", largeScreen: "full" }}
              showBalance={false}
              label="Connect"
            />
          )}
        </div>
      </div>
      {/* Phone nav row. The top bar is saturated by the wordmark + wallet
          button at 375px, and most users arrive in a wallet's in-app
          browser on a phone — without this row, /vaults was undiscoverable
          there and users who had already locked funds couldn't find them. */}
      <nav className="sm:hidden flex justify-center gap-6 border-t border-line">
        <NavItems links={APP_NAV_LINKS} pathname={pathname} padding="px-3" />
      </nav>
    </header>
  );
}
