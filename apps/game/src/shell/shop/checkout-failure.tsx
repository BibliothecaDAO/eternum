import { useEffect } from "react";

import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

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
