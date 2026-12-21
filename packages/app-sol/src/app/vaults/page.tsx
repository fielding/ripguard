"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { AnchorProvider } from "@coral-xyz/anchor";
import { type PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";

import { Header } from "@/components/Header";
import { ErrorBoundary, CardErrorBoundary } from "@/components/ErrorBoundary";
import { MobileWalletFallback } from "@/components/MobileWalletFallback";
import {
  SolUsdSource,
  TokenUsdEstimate,
  UsdEstimate,
} from "@/components/SolUsdAmount";
import { useToast } from "@/components/Toast";
import { explorerAccount, explorerTx } from "@/config/solsab";
import {
  displayForUnknownMint,
  type StreamTokenDisplay,
} from "@/config/tokens";
import { formatAmount, formatCountdown, formatLamports } from "@/lib/format";
import { useSolUsdRate, type SolUsdRate } from "@/hooks/useSolUsdRate";
import {
  getStreamsForSender,
  type DiscoveredStream,
} from "@/sol/vault-discovery";
import { buildWithdrawMaxTx } from "@/sol/withdraw";
import { resolveStreamTokens } from "@/sol/stream-token";
import { buildUnwrapWsolIxs, wsolAta } from "@/sol/unwrap";
import { sendViaWallet } from "@/lib/sendTx";
import {
  streamStatus,
  withdrawableAmount,
  streamProgress,
  secondsUntilNext,
} from "@/sol/vault-math";
import { trackClaim, trackContractError } from "@/lib/analytics";
import { isUserRejection, extractErrorReason, withWalletHint } from "@/lib/errors";

function shortKey(key: PublicKey | string, n = 4): string {
  const s = typeof key === "string" ? key : key.toBase58();
  return `${s.slice(0, n)}…${s.slice(-n)}`;
}

/** A mint we could not read: show raw base units under the mint address
 * rather than guess at decimals. */
function unreadableMintDisplay(mint: PublicKey): StreamTokenDisplay {
  const d = displayForUnknownMint(mint, 0, TOKEN_PROGRAM_ID);
  return { ...d, label: `${d.label} (raw units)` };
}

interface VaultCardProps {
  stream: DiscoveredStream;
  display: StreamTokenDisplay;
  now: bigint;
  onClaim: (stream: DiscoveredStream) => void;
  claiming: boolean;
  solUsdRate: SolUsdRate;
}

function VaultCard({
  stream,
  display,
  now,
  onClaim,
  claiming,
  solUsdRate,
}: VaultCardProps) {
  const { snapshot } = stream;
  const status = streamStatus(snapshot, now);
  const claimable = withdrawableAmount(snapshot, now);
  const progress = streamProgress(snapshot, now);
  const next = secondsUntilNext(snapshot, now);

  const canClaim = claimable > 0n && !snapshot.isDepleted;

  return (
    <article className="rounded-md border border-line p-5 sm:p-6 bg-background hover:border-cyan/40 transition-colors">
      <div className="flex items-start justify-between gap-3 sm:gap-4">
        <div className="min-w-0">
          <div className="eyebrow">
            <span
              className={
                status === "Streaming"
                  ? "text-cyan"
                  : status === "Settled"
                    ? "text-cyan"
                    : status === "Pending"
                      ? "text-muted"
                      : "text-faint"
              }
            >
              {status}
            </span>
          </div>
          <h2 className="mt-2 font-display text-xl sm:text-2xl tracking-tight tabular break-all">
            {formatAmount(snapshot.deposited, display)} {display.label}
          </h2>
          <TokenUsdEstimate
            units={snapshot.deposited}
            token={display.token}
            rate={solUsdRate}
            className="mt-0.5 block text-xs text-faint"
          />
          <p className="mt-1 text-xs text-faint font-mono">
            <a
              href={explorerAccount(stream.streamNftMint)}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-cyan underline decoration-line"
              title={stream.streamNftMint.toBase58()}
            >
              stream {shortKey(stream.streamNftMint)}
            </a>
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="eyebrow text-faint">Claimable</div>
          <div className="font-display text-lg sm:text-xl tabular text-cyan">
            {formatAmount(claimable, display)} {display.label}
          </div>
          <TokenUsdEstimate
            units={claimable}
            token={display.token}
            rate={solUsdRate}
            className="mt-0.5 block text-xs text-faint"
          />
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-6">
        <div className="h-1 rounded-full bg-line overflow-hidden">
          <div
            className="h-full bg-cyan transition-all duration-1000 ease-linear"
            style={{ width: `${(progress * 100).toFixed(2)}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between text-xs text-faint tabular">
          <span>{(progress * 100).toFixed(1)}% unlocked</span>
          {next !== null && (
            <span>
              {status === "Pending" ? "starts in" : "ends in"} {formatCountdown(next)}
            </span>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => onClaim(stream)}
          disabled={!canClaim || claiming}
          className="btn-primary !min-h-[2.5rem] !py-2 !px-4 !text-sm"
        >
          {claiming ? "Claiming…" : canClaim ? "Claim" : "Nothing to claim"}
        </button>
        <span className="text-xs text-faint tabular">
          Withdrawn: {formatAmount(snapshot.withdrawn, display)} {display.label}{" "}
          <TokenUsdEstimate
            units={snapshot.withdrawn}
            token={display.token}
            rate={solUsdRate}
            className="text-faint"
          />
        </span>
      </div>
    </article>
  );
}

function VaultsBody() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const toast = useToast();
  const solUsdRate = useSolUsdRate();

  const [streams, setStreams] = useState<DiscoveredStream[] | null>(null);
  const [tokenDisplays, setTokenDisplays] = useState<
    Map<string, StreamTokenDisplay>
  >(new Map());
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now, setNow] = useState<bigint>(BigInt(Math.floor(Date.now() / 1000)));
  const [claimingMint, setClaimingMint] = useState<string | null>(null);
  // Leftover wrapped SOL from claims made before auto-unwrap shipped (or
  // any wSOL the user is otherwise holding). Surfaced as a one-tap unwrap.
  const [wsolBalance, setWsolBalance] = useState<bigint | null>(null);
  const [unwrapping, setUnwrapping] = useState(false);

  // Tick the clock every second so countdowns feel live.
  useEffect(() => {
    const id = setInterval(() => {
      setNow(BigInt(Math.floor(Date.now() / 1000)));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // Read-only: this page only reads accounts and builds instructions with
  // Anchor; every signature goes through wallet.sendTransaction. Gating on
  // wallet.signTransaction used to leave wallets without it (some mobile /
  // in-app wallets) connected but staring at a blank page.
  const walletKey = wallet.publicKey;
  const provider = useMemo(() => {
    if (!walletKey) return null;
    const readOnlyWallet = {
      publicKey: walletKey,
      signTransaction: async <T,>(): Promise<T> => {
        throw new Error("Read-only provider cannot sign.");
      },
      signAllTransactions: async <T,>(): Promise<T[]> => {
        throw new Error("Read-only provider cannot sign.");
      },
      payer: undefined as never,
    };
    return new AnchorProvider(connection, readOnlyWallet, {
      commitment: "confirmed",
    });
  }, [connection, walletKey]);

  const loadStreams = useCallback(async () => {
    if (!provider || !wallet.publicKey) return;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await getStreamsForSender(provider, wallet.publicKey);
      const displays = await resolveStreamTokens(
        connection,
        result.map((s) => s.depositedTokenMint),
      );
      // Newest first by start time
      result.sort((a, b) =>
        a.snapshot.startTime > b.snapshot.startTime
          ? -1
          : a.snapshot.startTime < b.snapshot.startTime
            ? 1
            : 0,
      );
      setTokenDisplays(displays);
      setStreams(result);
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      setLoadError(e.message);
    } finally {
      setLoading(false);
    }
  }, [connection, provider, wallet.publicKey]);

  // Read the user's wSOL ATA balance. A missing ATA throws — that just
  // means zero wSOL, so we treat any failure as 0.
  const loadWsol = useCallback(async () => {
    if (!wallet.publicKey) return;
    try {
      const res = await connection.getTokenAccountBalance(
        wsolAta(wallet.publicKey),
        "confirmed",
      );
      setWsolBalance(BigInt(res.value.amount));
    } catch {
      setWsolBalance(0n);
    }
  }, [connection, wallet.publicKey]);

  // Auto-load on connect.
  useEffect(() => {
    if (wallet.connected) {
      loadStreams();
      loadWsol();
    } else {
      setStreams(null);
      setWsolBalance(null);
    }
  }, [wallet.connected, loadStreams, loadWsol]);

  const onClaim = useCallback(
    async (stream: DiscoveredStream) => {
      if (!provider || !wallet.publicKey) return;
      const mintStr = stream.streamNftMint.toBase58();
      setClaimingMint(mintStr);
      try {
        const { instructions } = await buildWithdrawMaxTx({
          provider,
          signer: wallet.publicKey,
          streamNftMint: stream.streamNftMint,
          depositedTokenMint: stream.depositedTokenMint,
          depositedTokenProgram: (
            tokenDisplays.get(stream.depositedTokenMint.toBase58()) ??
            unreadableMintDisplay(stream.depositedTokenMint)
          ).tokenProgram,
        });

        // Send unsigned via the wallet so Lighthouse can inject guard
        // instructions (see sendViaWallet). Claims trade stake-weighted
        // Helius landing for guard compatibility — fine for this small tx.
        const signature = await sendViaWallet(wallet, connection, instructions);

        trackClaim(mintStr);
        toast.toast("Claimed.", "success", {
          label: "View tx",
          href: explorerTx(signature),
        });
        // Refresh after claim. SOL claims auto-unwrap, so wSOL should
        // read back at 0 — refresh it too so any stale banner clears.
        await loadStreams();
        void loadWsol();
      } catch (err) {
        const e = err instanceof Error ? err : new Error(String(err));
        if (isUserRejection(e)) return;
        const friendly = extractErrorReason(e);
        trackContractError({
          action: "withdraw_max",
          error: friendly,
          contract: "sablier_lockup",
        });
        toast.toast(
          withWalletHint(friendly, wallet.wallet?.adapter.name),
          "error",
        );
      } finally {
        setClaimingMint(null);
      }
    },
    [connection, loadStreams, loadWsol, provider, toast, tokenDisplays, wallet],
  );

  // Unwrap leftover wSOL back to native SOL by closing the wSOL ATA.
  const onUnwrap = useCallback(async () => {
    if (!wallet.publicKey) return;
    setUnwrapping(true);
    try {
      const signature = await sendViaWallet(
        wallet,
        connection,
        buildUnwrapWsolIxs(wallet.publicKey),
      );
      toast.toast("Unwrapped to native SOL.", "success", {
        label: "View tx",
        href: explorerTx(signature),
      });
      void loadWsol();
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      if (isUserRejection(e)) return;
      toast.toast(
        withWalletHint(extractErrorReason(e), wallet.wallet?.adapter.name),
        "error",
      );
    } finally {
      setUnwrapping(false);
    }
  }, [connection, loadWsol, toast, wallet]);

  return (
    <main className="min-h-screen bg-background text-foreground">
      <Header />
      <section className="mx-auto max-w-4xl px-5 sm:px-8 py-12 sm:py-16">
        <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <div className="eyebrow">Your vaults</div>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl tracking-tight">
              Claim what&apos;s unlocked<span className="text-cyan">.</span>
            </h1>
            <SolUsdSource rate={solUsdRate} />
          </div>
          {wallet.connected && (
            <button
              type="button"
              onClick={loadStreams}
              disabled={loading}
              className="btn-secondary !min-h-[2.5rem] !py-2 !px-4 !text-sm shrink-0 mt-1"
            >
              {loading ? "Loading…" : "Refresh"}
            </button>
          )}
        </div>

        {!wallet.connected && (
          <>
            <div className="mt-10 rounded-md border border-line p-6 text-muted">
              Connect a Solana wallet from the header to see your locks.
            </div>
            <MobileWalletFallback />
          </>
        )}

        {/* Leftover wrapped SOL — typically from a claim made before
            auto-unwrap shipped. One tap closes the wSOL account and
            returns it as native SOL. */}
        {wallet.connected && wsolBalance !== null && wsolBalance > 0n && (
          <div className="mt-8 rounded-md border-2 border-cyan/50 bg-cyan/[0.05] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="font-display text-lg tracking-tight">
                  You have wrapped SOL to unwrap
                </h3>
                <p className="mt-1 text-sm text-foreground/85">
                  <span className="tabular font-semibold">
                    {formatLamports(wsolBalance)} wSOL{" "}
                    <UsdEstimate
                      lamports={wsolBalance}
                      rate={solUsdRate}
                      className="text-foreground/60 text-xs"
                    />
                  </span>{" "}
                  is sitting in your wallet. Unwrap it back to native SOL.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onUnwrap()}
                disabled={unwrapping}
                className="btn-primary !min-h-[2.75rem] !py-2.5 !px-5 !text-sm shrink-0 disabled:opacity-50"
              >
                {unwrapping ? "Unwrapping…" : "Unwrap → SOL"}
              </button>
            </div>
          </div>
        )}

        {wallet.connected && streams === null && !loadError && (
          <div className="mt-10 text-muted">Scanning your streams…</div>
        )}

        {wallet.connected && loadError && (
          <div className="mt-10 rounded-md border border-warning/40 p-6 text-warning text-sm">
            Couldn&apos;t load vaults: {loadError}
          </div>
        )}

        {wallet.connected && streams !== null && streams.length === 0 && (
          <div className="mt-10 rounded-md border border-line p-6 text-muted">
            No locks yet.{" "}
            <Link href="/create" className="text-cyan underline decoration-cyan/40">
              Create one
            </Link>
            .
          </div>
        )}

        {streams !== null && streams.length > 0 && (
          <div className="mt-10 grid gap-4">
            {streams.map((stream) => (
              <CardErrorBoundary key={stream.streamData.toBase58()}>
                <VaultCard
                  stream={stream}
                  display={
                    tokenDisplays.get(stream.depositedTokenMint.toBase58()) ??
                    unreadableMintDisplay(stream.depositedTokenMint)
                  }
                  now={now}
                  onClaim={onClaim}
                  claiming={
                    claimingMint === stream.streamNftMint.toBase58()
                  }
                  solUsdRate={solUsdRate}
                />
              </CardErrorBoundary>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default function VaultsPage() {
  return (
    <ErrorBoundary>
      <VaultsBody />
    </ErrorBoundary>
  );
}
