import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ShopPaymentMethods } from "@realms-world/identity";
import { useCallback, useEffect, useRef, useState } from "react";

import { identityClient } from "@/hooks/context/identity-session";

import { useAwaitDirectoryBlock, useDirectory } from "../herald";
import { invalidateWalletBalances } from "../value/token-balance";
import type { ShopGameRef } from "./fragment-payment";
import type { ShopOrder } from "./fragments-route";
import { rereadMomentPacks } from "./open-moment-packs";
import {
  forgetPaymentInFlight,
  keepPaymentInFlight,
  type PaymentInFlight,
  paymentInFlightOf,
  reportPayment,
  usePaymentInFlight,
} from "./payment-in-flight";

export interface StarknetPayer {
  readonly address: string;
  readonly name: string;
  readonly passkey: boolean;
}

export type Paying =
  | { readonly rail: "first" | "choose" | "stripe" | "ethereum" | "solana" }
  | { readonly rail: "starknet"; readonly from: StarknetPayer };

const deliveryKey = (account: string | null) => ["shell", "shop-delivered", account] as const;

export const useHasDelivered = (account: string | null): boolean =>
  useQuery<boolean>({ queryKey: deliveryKey(account), queryFn: skipToken }).data === true;

export interface ShopCheckout {
  readonly selection: ShopOrder | null;
  readonly paying: Paying | null;
  readonly inFlight: PaymentInFlight | null;
  readonly methods: ShopPaymentMethods | undefined;
  readonly methodsPending: boolean;
  readonly isOpen: boolean;
  readonly isDeclined: boolean;
  readonly hasDelivered: boolean;
  readonly askAgain: () => void;
  readonly open: (order: ShopOrder) => void;
  readonly startPaying: (paying: Paying | null) => void;
  readonly close: () => void;
  readonly askingPayment: (payment: PaymentInFlight) => () => void;
  readonly recordPayment: (payment: PaymentInFlight) => void;
  readonly resetAfterDelivery: () => void;
  readonly settlePayment: () => void;
}

export function useShopCheckout({
  account,
  game,
  webCheckout,
  initialSelection,
  onDismiss,
}: {
  account: string;
  game: ShopGameRef | null;
  webCheckout: boolean;
  initialSelection: ShopOrder | null;
  onDismiss?: () => void;
}): ShopCheckout {
  const queryClient = useQueryClient();
  const confirmedBlock = useRef(0);
  confirmedBlock.current = useDirectory().data?.confirmedBlock ?? 0;
  const awaitDirectoryBlock = useAwaitDirectoryBlock();
  const [selection, setSelection] = useState<ShopOrder | null>(initialSelection);
  const [paying, setPaying] = useState<Paying | null>(null);
  const stored = usePaymentInFlight(account);
  const [revealing, setRevealing] = useState<PaymentInFlight | null>(null);
  const [deliveryDismissed, setDeliveryDismissed] = useState(false);
  const hasDelivered = useHasDelivered(account);
  const [isDeclined, setDeclined] = useState(false);
  const inFlight = stored ?? revealing;
  const methodsQuery = useQuery({
    queryKey: ["shopPaymentMethods"],
    queryFn: () => identityClient.shopPaymentMethods(),
    enabled: webCheckout,
    retry: false,
  });
  const methods = methodsQuery.data;
  const canBuyNow = webCheckout && game !== null;
  const isOpen = webCheckout && (inFlight !== null ? !deliveryDismissed : selection !== null && game !== null);

  const close = useCallback(() => {
    setDeclined(false);
    setPaying(null);
    setSelection(null);
    if (stored) setDeliveryDismissed(true);
    else setRevealing(null);
    onDismiss?.();
  }, [onDismiss, stored]);

  const open = useCallback(
    (next: ShopOrder) => {
      if (stored) {
        setDeliveryDismissed(false);
        return;
      }
      if (!canBuyNow) return;
      setRevealing(null);
      setDeliveryDismissed(false);
      setDeclined(false);
      setPaying(null);
      setSelection(next);
    },
    [canBuyNow, stored],
  );

  const askingPayment = useCallback(
    (payment: PaymentInFlight) => {
      keepPaymentInFlight(account, payment);
      setDeliveryDismissed(false);
      return () => {
        forgetPaymentInFlight(account);
        setDeclined(true);
      };
    },
    [account],
  );

  const recordPayment = useCallback(
    (payment: PaymentInFlight) => {
      keepPaymentInFlight(account, payment);
      reportPayment(payment);
      void invalidateWalletBalances(queryClient);
      setPaying(null);
      setSelection(null);
      setDeliveryDismissed(false);
    },
    [account, queryClient],
  );

  const resetAfterDelivery = useCallback(() => {
    forgetPaymentInFlight(account);
    setRevealing(null);
    setDeliveryDismissed(false);
    setPaying(null);
    setSelection(null);
    onDismiss?.();
  }, [account, onDismiss]);

  const settlePayment = useCallback(() => {
    const settled = paymentInFlightOf(account);
    if (settled) setRevealing(settled);
    queryClient.setQueryData(deliveryKey(account), true);
    void invalidateWalletBalances(queryClient);
    void rereadMomentPacks(queryClient);
    awaitDirectoryBlock(confirmedBlock.current + 1);
  }, [account, queryClient, awaitDirectoryBlock]);

  useEffect(() => {
    if (revealing && stored?.quoteId === revealing.quoteId) forgetPaymentInFlight(account);
  }, [account, revealing, stored]);

  return {
    selection,
    paying,
    inFlight,
    methods,
    methodsPending: methodsQuery.isPending,
    isOpen,
    isDeclined,
    hasDelivered,
    askAgain: () => setDeclined(false),
    open,
    startPaying: setPaying,
    close,
    askingPayment,
    recordPayment,
    resetAfterDelivery,
    settlePayment,
  };
}
