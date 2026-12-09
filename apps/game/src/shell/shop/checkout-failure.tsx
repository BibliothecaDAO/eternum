import { useEffect } from "react";

import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

import { tokenBalanceTextOf, tokenNeededTextOf } from "../value/ledger";
import type { EvmFundsShortError } from "./evm-wallet";

export type CheckoutStep = keyof typeof words.fragmentsPage.checkoutFailed;

export const CheckoutFailure = ({ step, error, retry }: { step: CheckoutStep; error: unknown; retry?: () => void }) => {
  useEffect(() => {
    console.error("checkout_failed", { step, error });
  }, [error, step]);
  return (
    <AppNotice
      tone="bad"
      line={words.fragmentsPage.checkoutFailed[step]}
      actions={
        retry && (
          <AppButton kind="secondary" onClick={retry}>
            {words.tryAgain}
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
    ? words.fragmentsPage.evmPaymentShort(symbol, neededText, heldText)
    : words.fragmentsPage.evmFeeShort(symbol, neededText, heldText);
};
