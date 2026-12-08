import { useEffect } from "react";

import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { FRAGMENTS_PAGE_WORDS, TRY_AGAIN } from "@/ui/design-system/kit/words";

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
