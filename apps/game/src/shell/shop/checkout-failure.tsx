import { useEffect } from "react";

import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { FRAGMENTS_PAGE_WORDS, TRY_AGAIN } from "@/ui/design-system/kit/words";

import { tokenBalanceTextOf, tokenNeededTextOf } from "../value/ledger";
import type { EvmFundsShortError } from "./evm-wallet";

export type CheckoutStep = keyof typeof FRAGMENTS_PAGE_WORDS.checkoutFailed;

export const CheckoutFailure = ({ step, error, retry }: { step: CheckoutStep; error: unknown; retry?: () => void }) => {
  useEffect(() => {
    console.error("checkout_failed", { step, error });
  }, [error, step]);
  return (
    <AppNotice
      tone="bad"
      line={FRAGMENTS_PAGE_WORDS.checkoutFailed[step]}
      actions={
        retry && (
          <AppButton kind="secondary" onClick={retry}>
            {TRY_AGAIN}
          </AppButton>
        )
      }
    />
  );
};

export const evmShortfallLine = ({ short, symbol, decimals, needed, held }: EvmFundsShortError["shortfall"]) => {
  const neededText = tokenNeededTextOf(needed, decimals);
  const heldText = tokenBalanceTextOf(held, decimals);
  return short === "payment"
    ? FRAGMENTS_PAGE_WORDS.evmPaymentShort(symbol, neededText, heldText)
    : FRAGMENTS_PAGE_WORDS.evmFeeShort(symbol, neededText, heldText);
};
