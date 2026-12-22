import { useMemo, useState, useSyncExternalStore } from "react";
import { IdentityRequestError, type FragmentPayment } from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";
import { l2Provider } from "@/runtime/l2-rpc";

import type { PaymentRailKey } from "./fragment-payment";
import type { DirectPurchaseTarget } from "./fragments-route";
import { PAYMENT_IN_FLIGHT_KEY } from "./payment-in-flight-key";

export interface CheckoutStage {
  readonly stage: "idle" | "sending";
  readonly setStage: (stage: "idle" | "sending") => void;
}

export const useCheckoutStage = (): CheckoutStage => {
  const [stage, setStage] = useState<CheckoutStage["stage"]>("idle");
  return { stage, setStage };
};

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

const keyOf = (account: string) => `${PAYMENT_IN_FLIGHT_KEY}:${account}`;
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
  void reportOf(payment)?.catch((error: unknown) => console.error("payment_not_reported", error));
};

export const paymentStatusOf = async (payment: PaymentInFlight): Promise<FragmentPayment> => {
  const answer = await quoteStatusOf(payment);
  if (answer.state !== "awaiting") return answer;
  const reported = reportOf(payment);
  if (reported) return reported;
  if (await isNeverSent(payment)) throw new IdentityRequestError(410, "quote_expired");
  return answer;
};

const quoteStatusOf = ({ quoteId, rail }: PaymentInFlight): Promise<FragmentPayment> => {
  if (rail === "stripe") return identityClient.stripePayment(quoteId);
  return rail === "starknet"
    ? identityClient.fragmentQuoteStatus(quoteId)
    : identityClient.externalQuoteStatus(quoteId);
};

const reportOf = ({ quoteId, rail, hash }: PaymentInFlight): Promise<FragmentPayment> | null => {
  if (hash === null || rail === "stripe") return null;
  return rail === "starknet"
    ? identityClient.payFragments(quoteId, hash)
    : identityClient.payExternalPayment(quoteId, hash);
};

const isNeverSent = async ({ owner, nonce, hash, expiresAt }: PaymentInFlight) =>
  hash === null &&
  owner !== null &&
  nonce !== null &&
  expiresAt !== null &&
  Date.now() > expiresAt * 1000 &&
  BigInt(await l2Provider().getNonceForAddress(owner, "latest")) <= BigInt(nonce);
