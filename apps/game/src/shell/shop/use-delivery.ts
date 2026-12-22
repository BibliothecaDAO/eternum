import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";

import { playSound } from "@/audio/sound-cues";
import { seeLine } from "@/ui/features/frontier/opening/opening-store";

import { shopRefusalOf } from "./fragment-payment";
import { type PaymentInFlight, paymentStatusOf } from "./payment-in-flight";

const POLL_MS = 3_000;

export const useDelivery = (inFlight: PaymentInFlight, onSettled: () => void) => {
  const payment = useQuery({
    queryKey: ["paymentStatus", inFlight.quoteId],
    queryFn: () => paymentStatusOf(inFlight),
    refetchInterval: (query) => (query.state.data?.state === "delivered" || !query.state.data ? false : POLL_MS),
    retry: false,
  });
  const refusal = shopRefusalOf(payment.error);
  const isSettled = payment.data?.state === "delivered" || (refusal !== null && refusal !== "quote_expired");
  const isDelivered = payment.data?.state === "delivered";
  const giftLine = payment.data?.giftLine;
  useEffect(() => {
    if (isDelivered) playSound("shop.reward");
  }, [isDelivered]);
  useEffect(() => {
    if (giftLine) void seeLine(giftLine);
  }, [giftLine]);
  useEffect(() => {
    if (isSettled) onSettled();
  }, [isSettled, onSettled]);
  useEffect(() => {
    if (payment.error) console.error("checkout_failed", { step: "check", error: payment.error });
  }, [payment.error]);
  return {
    payment: payment.data ?? null,
    isUnread: payment.isError,
    isDelivered,
    refusal,
    check: () => void payment.refetch(),
  };
};
