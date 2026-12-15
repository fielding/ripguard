import { BaseError, InsufficientFundsError, InternalRpcError, UnknownRpcError } from "viem";

/** Check if a wagmi/viem error is a user wallet rejection */
export function isUserRejection(error: Error | null): boolean {
  if (!error) return false;
  const msg = error.message?.toLowerCase() ?? "";
  return (
    msg.includes("user rejected") ||
    msg.includes("user denied") ||
    msg.includes("rejected the request")
  );
}

// Wallets word "can't pay the network fee" many ways, and the ones viem
// doesn't recognise (Trust Wallet) arrive as a bare "unknown RPC error".
const NO_GAS_MONEY =
  /insufficient funds|insufficient balance for (gas|fee|transfer)|not enough (balance|funds) for (gas|fee)|exceeds (transaction )?sender account balance|insufficient (eth|bnb|pol|matic|avax|native)/i;

/** A generic wallet error with no recognisable cause. */
function genericWalletError(error: Error): BaseError | null {
  if (!(error instanceof BaseError)) return null;
  const found = error.walk((e) => e instanceof UnknownRpcError || e instanceof InternalRpcError);
  return found instanceof BaseError ? found : null;
}

/** Extract a human-readable reason from a wagmi/viem contract error.
 *  Falls back to a generic message if nothing useful is found.
 *  `nativeSymbol` names the coin that pays network fees (ETH, BNB, …). */
export function extractErrorReason(
  error: Error | null,
  { nativeSymbol }: { nativeSymbol?: string } = {},
): string {
  if (!error) return "Transaction failed.";
  const msg = error.message ?? "";
  const feeCoin = nativeSymbol ?? "gas";

  // Checked first: an empty gas tank is the most common failure, and its
  // message can also contain "chain" (viem appends the request's chain).
  if (
    (error instanceof BaseError && error.walk((e) => e instanceof InsufficientFundsError)) ||
    NO_GAS_MONEY.test(msg)
  ) {
    return `Not enough ${feeCoin} to pay the network fee. Add a little to your wallet and try again.`;
  }

  // Wallet is on a chain we don't support / mismatch between requested
  // chain and active chain. Surfaces as "ChainMismatchError" or the
  // less-specific "does not match the target chain" string.
  if (
    msg.includes("ChainMismatchError") ||
    msg.includes("does not match the target chain") ||
    msg.includes("chain mismatch") ||
    msg.includes("ChainNotConfiguredError") ||
    msg.includes("UnknownRpcError") && msg.toLowerCase().includes("chain")
  ) {
    return "Your wallet is on a different network than this page. Switch networks in your wallet (or use the network switcher in the header).";
  }

  // Viem contract revert reasons: "reverted with reason string 'Foo'"
  const revertMatch = msg.match(
    /reverted with reason string ['"]([^'"]+)['"]/
  );
  if (revertMatch) return revertMatch[1];

  // Viem custom error: "reverted with custom error 'ErrorName(...)'"
  const customMatch = msg.match(
    /reverted with custom error ['"]([^'"(]+)/
  );
  if (customMatch) return `Contract error: ${customMatch[1]}`;

  // Solidity panic codes
  if (msg.includes("reverted with panic code"))
    return "Contract panic (arithmetic error).";

  // Gas estimation failures
  if (
    msg.includes("gas required exceeds") ||
    msg.includes("out of gas") ||
    msg.includes("intrinsic gas too low")
  )
    return "Transaction would fail on-chain (out of gas or revert).";

  // ERC-20 common reverts embedded in message
  if (msg.includes("ERC20: transfer amount exceeds balance"))
    return "Not enough tokens in the wallet.";
  if (msg.includes("ERC20: insufficient allowance"))
    return "Token approval is too low. Approve again.";

  // The wallet failed without a code viem knows. Its own words, if any, are
  // the only clue the user (and a support screenshot) will get.
  const generic = genericWalletError(error);
  if (generic) {
    const details = generic.details?.trim();
    if (details && details !== generic.shortMessage && !details.startsWith("0x")) {
      return `Your wallet returned an error: ${details.slice(0, 140)}`;
    }
    return `Your wallet returned an error without a reason. If you have no ${feeCoin} for network fees, add a little and try again.`;
  }

  // Generic fallback — keep first sentence so we don't dump a stack
  // trace into a toast.
  const trimmed = msg.split(/\.\s|\n/)[0].slice(0, 140).trim();
  if (trimmed && trimmed.length > 8 && !trimmed.includes("0x")) {
    return `${trimmed}.`;
  }
  return "Transaction failed. Please try again.";
}
