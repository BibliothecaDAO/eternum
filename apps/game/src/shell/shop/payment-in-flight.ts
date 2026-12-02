import { useMemo, useSyncExternalStore } from "react";
import { IdentityRequestError, type FragmentPayment } from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";
import { l2Provider } from "@/runtime/l2-rpc";

import type { PaymentRailKey } from "./fragment-payment";
import type { DirectPurchaseTarget } from "./fragments-route";

export interface PaymentInFlight {
  quoteId: string;
  rail: PaymentRailKey;
  fragments: number;
  target?: DirectPurchaseTarget;
  owner: string | null;
  nonce: string | null;
  hash: string | null;
  expiresAt: number | null;
  at: number;
}

const KEY = "realms.payment-in-flight";
const keyOf = (account: string) => `${KEY}:${account}`;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

const parsed = (stored: string | null): PaymentInFlight | null => {
  try {
    return JSON.parse(stored ?? "null") as PaymentInFlight | null;
  } catch {
    return null;
  }
};

export const paymentInFlightOf = (account: string): PaymentInFlight | null =>
  parsed(localStorage.getItem(keyOf(account)));

export const keepPaymentInFlight = (account: string, payment: PaymentInFlight) => {
  localStorage.setItem(keyOf(account), JSON.stringify(payment));
  changed();
};

export const forgetPaymentInFlight = (account: string) => {
  localStorage.removeItem(keyOf(account));
  changed();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

export const usePaymentInFlight = (account: string): PaymentInFlight | null => {
  const stored = useSyncExternalStore(subscribe, () => localStorage.getItem(keyOf(account)));
  return useMemo(() => parsed(stored), [stored]);
};

export const reportPayment = (payment: PaymentInFlight) => {
  const { quoteId, hash, rail } = payment;
  if (!hash || rail === "stripe") return;
  const report =
    rail === "starknet" ? identityClient.payFragments(quoteId, hash) : identityClient.payExternalPayment(quoteId, hash);
  void report.catch((error: unknown) => console.error("payment_not_reported", error));
};

export const paymentStatusOf = async (payment: PaymentInFlight): Promise<FragmentPayment> => {
  const answer =
    payment.rail === "stripe"
      ? await identityClient.stripePayment(payment.quoteId)
      : payment.rail === "starknet"
        ? await identityClient.fragmentQuoteStatus(payment.quoteId)
        : await identityClient.externalQuoteStatus(payment.quoteId);
  if (answer.state === "awaiting" && (await isNeverSent(payment))) throw new IdentityRequestError(410, "quote_expired");
  return answer;
};

const isNeverSent = async ({ owner, nonce, hash, expiresAt }: PaymentInFlight) =>
  hash === null &&
  owner !== null &&
  nonce !== null &&
  expiresAt !== null &&
  Date.now() > expiresAt * 1000 &&
  BigInt(await l2Provider().getNonceForAddress(owner, "latest")) <= BigInt(nonce);
