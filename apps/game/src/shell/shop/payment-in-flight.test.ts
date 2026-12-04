import { afterEach, expect, it, vi } from "vitest";

const chain = vi.hoisted(() => ({ nonce: "0x5" }));
vi.mock("@/runtime/l2-rpc", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/l2-rpc")>()),
  l2Provider: () => ({ getNonceForAddress: async () => chain.nonce }),
}));

import { identityClient } from "@/hooks/context/identity-session";

import {
  forgetPaymentInFlight,
  keepPaymentInFlight,
  paymentInFlightOf,
  paymentStatusOf,
  type PaymentInFlight,
} from "./payment-in-flight";

const ACCOUNT = "realms-1";
const asked = (expiresAt: number): PaymentInFlight => ({
  quoteId: "quote-1",
  rail: "starknet",
  fragments: 500,
  owner: "0x4a1",
  nonce: "0x5",
  hash: null,
  expiresAt,
  at: Date.now(),
});
const past = () => Math.floor(Date.now() / 1000) - 1;
const future = () => Math.floor(Date.now() / 1000) + 180;

afterEach(() => {
  vi.restoreAllMocks();
  chain.nonce = "0x5";
  localStorage.clear();
});

it("keeps one payment in flight per account until it is forgotten", () => {
  keepPaymentInFlight(ACCOUNT, asked(future()));
  keepPaymentInFlight(ACCOUNT, { ...asked(future()), hash: "0xtx" });
  expect(paymentInFlightOf(ACCOUNT)).toMatchObject({ quoteId: "quote-1", hash: "0xtx" });
  forgetPaymentInFlight(ACCOUNT);
  expect(paymentInFlightOf(ACCOUNT)).toBeNull();
});

it("calls a payment whose wallet never answered never sent once its quote has expired with the account's nonce unmoved", async () => {
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "awaiting" });
  await expect(paymentStatusOf(asked(past()))).rejects.toMatchObject({ code: "quote_expired" });
});

it("waits on it while its quote is open, and once the account's nonce has moved, for the server to find it", async () => {
  vi.spyOn(identityClient, "fragmentQuoteStatus").mockResolvedValue({ state: "awaiting" });
  await expect(paymentStatusOf(asked(future()))).resolves.toEqual({ state: "awaiting" });
  chain.nonce = "0x6";
  await expect(paymentStatusOf(asked(past()))).resolves.toEqual({ state: "awaiting" });
});
