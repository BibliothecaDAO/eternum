import { notice } from "@/three/ui/ui-kit";
import { formatDate } from "@bibliothecadao/types";
import { isRecoveryStanding, WALLET_RECOVERY } from "@realms-world/identity/wallet";
import { useState } from "react";

import { useOwnWallet } from "@/hooks/context/default-wallet";
import { readWalletEscapeAgain, useWalletEscape } from "@/hooks/context/wallet-escape";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { PasskeyWindow } from "./passkey-window";

export const WalletAlert = () => {
  const address = useOwnWallet().wallet?.address ?? null;
  const escape = useWalletEscape(address);
  const [closed, setClosed] = useState(false);
  if (address === null || !escape || !isRecoveryStanding(escape) || closed) return null;
  return (
    <PasskeyWindow
      title={words.wallet.realmsWallet}
      body={[
        notice({
          tint: "gold",
          iconUrl: iconUrl("warning"),
          line: words.wallet.recoveryUnderWay(formatDate(escape.readyAt ?? undefined)),
          urgent: true,
        }),
      ]}
      calls={[{ contractAddress: address, entrypoint: WALLET_RECOVERY.cancel, calldata: [] }]}
      verb={words.wallet.cancelRecovery}
      kind="danger"
      onLanded={() => void readWalletEscapeAgain(address)}
      onClose={() => setClosed(true)}
    />
  );
};
