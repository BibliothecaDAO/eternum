import { formatDate } from "@bibliothecadao/types";
import { isRecoveryStanding, WALLET_RECOVERY } from "@realms-world/identity/wallet";
import { useState } from "react";

import { useOwnWallet } from "@/hooks/context/default-wallet";
import { readWalletEscapeAgain, useWalletEscape } from "@/hooks/context/wallet-escape";
import { PasskeyWindow } from "@/launcher/windows/passkey-window";
import { AppButton, AppNotice } from "@/ui/design-system/kit/app-elements";
import { words } from "@/ui/design-system/kit/words";

export const WalletRecoveryNotice = () => {
  const address = useOwnWallet().wallet?.address ?? null;
  const escape = useWalletEscape(address);
  const [cancelling, setCancelling] = useState(false);
  if (address === null || !escape || !isRecoveryStanding(escape)) return null;
  return (
    <section
      data-surface="shell"
      data-band="recovery"
      className="pointer-events-auto flex w-full max-w-xl flex-col gap-2 rounded-xl bg-kit-ground"
    >
      <AppNotice
        tone="warn"
        stacks
        line={words.wallet.recoveryUnderWay(formatDate(escape.readyAt ?? undefined))}
        actions={
          !cancelling && (
            <AppButton kind="secondary" onClick={() => setCancelling(true)}>
              {words.wallet.cancelRecovery}
            </AppButton>
          )
        }
      />
      {cancelling && (
        <PasskeyWindow
          title={words.wallet.cancelRecovery}
          body={[]}
          calls={[{ contractAddress: address, entrypoint: WALLET_RECOVERY.cancel, calldata: [] }]}
          onLanded={() => {
            setCancelling(false);
            void readWalletEscapeAgain(address);
          }}
          onClose={() => setCancelling(false)}
        />
      )}
    </section>
  );
};
