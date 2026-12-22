import { formatDate } from "@bibliothecadao/types";
import { isRecoveryStanding, WALLET_RECOVERY } from "@realms-world/identity/wallet";
import { useState } from "react";

import { useOwnWallet } from "@/hooks/context/default-wallet";
import { readWalletEscapeAgain, useWalletEscape } from "@/hooks/context/wallet-escape";
import { icon, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiBox } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { PasskeyWindow } from "./passkey-window";

const WARNING_ICON = 32;

export const WalletAlert = () => {
  const address = useOwnWallet().wallet?.address ?? null;
  const escape = useWalletEscape(address);
  const [closed, setClosed] = useState(false);
  if (address === null || !escape || !isRecoveryStanding(escape) || closed) return null;
  return (
    <PasskeyWindow
      title={words.wallet.realmsWallet}
      body={[warningLine(words.wallet.recoveryUnderWay(formatDate(escape.readyAt ?? undefined)))]}
      calls={[{ contractAddress: address, entrypoint: WALLET_RECOVERY.cancel, calldata: [] }]}
      verb={words.wallet.cancelRecovery}
      kind="danger"
      onLanded={() => void readWalletEscapeAgain(address)}
      onClose={() => setClosed(true)}
    />
  );
};

const warningLine = (line: string): UiBox =>
  row([icon(iconUrl("warning"), WARNING_ICON), text(line, TYPE.strong, TONE.ink, { shrink: true })], {
    gap: 12,
    align: "center",
    element: { tag: "div", attributes: { role: "alert" } },
  });
