import { track } from "@vercel/analytics";

export function trackEvent(
  name: string,
  properties?: Record<string, string | number | boolean>
) {
  try {
    track(name, properties);
  } catch {
    // Analytics should never break the app
  }
}

export function trackWalletConnect() {
  trackEvent("wallet_connected");
}

/**
 * `amount` is in whole tokens of `token`. `amountUsd` is omitted when no
 * dollar value is known (a SOL lock while the Pyth quote is unavailable)
 * rather than logging token units as dollars.
 */
interface LockAmount {
  token: string;
  amount: number;
  amountUsd: number | null;
}

function amountProps(a: LockAmount): Record<string, string | number> {
  return a.amountUsd === null
    ? { token: a.token, amount: a.amount }
    : { token: a.token, amount: a.amount, amountUsd: a.amountUsd };
}

export function trackLockCreated(
  params: LockAmount & {
    schedule: string;
    cliffSeconds: number;
    totalSeconds: number;
  },
) {
  trackEvent("lock_created", {
    ...amountProps(params),
    schedule: params.schedule,
    cliffSeconds: params.cliffSeconds,
    totalSeconds: params.totalSeconds,
  });
}

export function trackLockApproved(params: LockAmount) {
  trackEvent("lock_approved", amountProps(params));
}

export function trackClaim(streamId: string) {
  trackEvent("vault_claimed", { streamId });
}

export function trackContractError(params: {
  action: string;
  error: string;
  contract?: string;
}) {
  trackEvent("contract_error", {
    action: params.action,
    error: params.error.slice(0, 200),
    contract: params.contract ?? "unknown",
  });
}

export function trackAppError(params: {
  message: string;
  componentStack?: string;
}) {
  trackEvent("app_error", {
    message: params.message.slice(0, 200),
    componentStack: (params.componentStack ?? "").slice(0, 200),
  });
}
