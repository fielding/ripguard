import { describe, it, expect } from "vitest";
import {
  BaseError,
  InsufficientFundsError,
  TransactionExecutionError,
  UnknownRpcError,
} from "viem";
import { base } from "viem/chains";
import { isUserRejection, extractErrorReason } from "./errors";

describe("isUserRejection", () => {
  it("returns false for null", () => {
    expect(isUserRejection(null)).toBe(false);
  });

  it("detects MetaMask-style rejection", () => {
    expect(isUserRejection(new Error("User rejected the request."))).toBe(true);
  });

  it("detects WalletConnect-style rejection", () => {
    expect(isUserRejection(new Error("User denied transaction signature"))).toBe(true);
  });

  it("detects generic rejection", () => {
    expect(isUserRejection(new Error("user rejected"))).toBe(true);
  });

  it("returns false for unrelated errors", () => {
    expect(isUserRejection(new Error("out of gas"))).toBe(false);
    expect(isUserRejection(new Error("insufficient funds"))).toBe(false);
    expect(isUserRejection(new Error("network error"))).toBe(false);
  });
});

describe("extractErrorReason", () => {
  it("returns generic message for null", () => {
    expect(extractErrorReason(null)).toBe("Transaction failed.");
  });

  it("extracts Solidity revert reason", () => {
    const err = new Error("reverted with reason string 'ERC20: transfer amount exceeds balance'");
    expect(extractErrorReason(err)).toBe("ERC20: transfer amount exceeds balance");
  });

  it("extracts custom error name", () => {
    const err = new Error("reverted with custom error 'SablierLockup_ZeroAmount()'");
    expect(extractErrorReason(err)).toBe("Contract error: SablierLockup_ZeroAmount");
  });

  it("detects panic codes", () => {
    const err = new Error("reverted with panic code 0x11");
    expect(extractErrorReason(err)).toBe("Contract panic (arithmetic error).");
  });

  it("detects gas errors", () => {
    expect(extractErrorReason(new Error("gas required exceeds allowance")))
      .toBe("Transaction would fail on-chain (out of gas or revert).");
    expect(extractErrorReason(new Error("out of gas")))
      .toBe("Transaction would fail on-chain (out of gas or revert).");
    expect(extractErrorReason(new Error("intrinsic gas too low")))
      .toBe("Transaction would fail on-chain (out of gas or revert).");
  });

  it("detects insufficient funds and names the fee coin", () => {
    expect(extractErrorReason(new Error("insufficient funds for gas * price + value"), { nativeSymbol: "BNB" }))
      .toBe("Not enough BNB to pay the network fee. Add a little to your wallet and try again.");
    expect(extractErrorReason(new Error("Insufficient balance for gas")))
      .toBe("Not enough gas to pay the network fee. Add a little to your wallet and try again.");
  });

  it("finds insufficient funds deep in a viem error chain", () => {
    const err = new TransactionExecutionError(
      new InsufficientFundsError({ cause: new BaseError("whatever the node said") }),
      { account: { address: "0x0000000000000000000000000000000000000001", type: "json-rpc" }, chain: base },
    );
    expect(extractErrorReason(err, { nativeSymbol: "ETH" })).toMatch(/^Not enough ETH to pay the network fee/);
  });

  it("surfaces the wallet's own words for an unknown RPC error", () => {
    // Trust Wallet with an empty gas tank: an error code viem doesn't know.
    const err = new UnknownRpcError(new Error("Balance too low to cover this transaction"));
    expect(extractErrorReason(err, { nativeSymbol: "ETH" }))
      .toBe("Your wallet returned an error: Balance too low to cover this transaction");
  });

  it("points at gas when an unknown RPC error carries no reason", () => {
    const err = new UnknownRpcError(new Error(""));
    expect(extractErrorReason(err, { nativeSymbol: "POL" })).toBe(
      "Your wallet returned an error without a reason. If you have no POL for network fees, add a little and try again.",
    );
  });

  it("detects ERC-20 specific errors", () => {
    expect(extractErrorReason(new Error("ERC20: transfer amount exceeds balance")))
      .toBe("Not enough tokens in the wallet.");
    expect(extractErrorReason(new Error("ERC20: insufficient allowance")))
      .toBe("Token approval is too low. Approve again.");
  });

  it("preserves a clean first sentence for unknown errors", () => {
    expect(extractErrorReason(new Error("something unexpected. with details")))
      .toBe("something unexpected.");
  });

  it("falls back to generic for hex-blob errors", () => {
    expect(extractErrorReason(new Error("0xdeadbeef internal error")))
      .toBe("Transaction failed. Please try again.");
  });

  it("translates ChainMismatchError", () => {
    expect(extractErrorReason(new Error("ChainMismatchError: chain ID does not match")))
      .toContain("different network");
  });
});
