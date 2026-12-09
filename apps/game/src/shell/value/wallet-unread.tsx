import { words } from "@/ui/design-system/kit/words";
import { AppButton } from "@/ui/design-system/kit/app-elements";

/** The account's wallet could not be read: never taken for none (that would ask a passkey owner for another wallet). */
export const WalletUnread = ({ onRetry }: { onRetry: () => void }) => (
  <div className="flex w-full flex-col gap-2.5">
    <span className="text-app-label text-app-bad">{words.wallet.walletUnread}</span>
    <AppButton kind="secondary" icon="refresh" onClick={onRetry}>
      {words.wallet.tryAgain}
    </AppButton>
  </div>
);
