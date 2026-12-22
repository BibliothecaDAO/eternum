import { formatDate } from "@bibliothecadao/types";
import type { WalletStanding } from "@realms-world/identity";
import {
  backupRemoveCall,
  coSignerReplacement,
  isEscapeStanding,
  isRecoveryStanding,
  WALLET_RECOVERY,
} from "@realms-world/identity/wallet";
import { useState } from "react";
import type { Call } from "starknet";

import { useOwnWallet } from "@/hooks/context/default-wallet";
import { useWalletEscape } from "@/hooks/context/wallet-escape";
import { readWalletStandingAgain, useWalletStanding } from "@/hooks/context/wallet-standing";
import { icon, read, TONE, TYPE } from "@/three/ui/ui-kit";
import { row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { callOf, type WalletChangeProof } from "@/ui/modules/identity/wallet-send";

import { PasskeyWindow } from "./passkey-window";

const WARNING_ICON = 32;

interface WalletAsk {
  title: string;
  body: UiNode;
  call: Call;
  verb?: string;
  kind?: "primary" | "danger";
  change?: WalletChangeProof;
}

export const WalletAlert = () => {
  const address = useOwnWallet().wallet?.address ?? null;
  const escape = useWalletEscape(address);
  const { standing } = useWalletStanding();
  const [closed, setClosed] = useState(false);
  const ask = address === null ? null : (recoveryAsk(address, escape) ?? standingAsk(address, standing));
  if (address === null || ask === null || closed) return null;
  return (
    <PasskeyWindow
      title={ask.title}
      body={[ask.body]}
      calls={[ask.call]}
      change={ask.change}
      verb={ask.verb}
      kind={ask.kind}
      onLanded={() => void readWalletStandingAgain(address)}
      onClose={() => setClosed(true)}
    />
  );
};

const recoveryAsk = (address: string, escape: ReturnType<typeof useWalletEscape>): WalletAsk | null =>
  escape && isRecoveryStanding(escape)
    ? {
        title: words.wallet.realmsWallet,
        body: warningLine(words.wallet.recoveryUnderWay(formatDate(escape.readyAt ?? undefined))),
        call: { contractAddress: address, entrypoint: WALLET_RECOVERY.cancel, calldata: [] },
        verb: words.wallet.cancelRecovery,
        kind: "danger",
      }
    : null;

const standingAsk = (address: string, standing: WalletStanding | undefined): WalletAsk | null => {
  if (!standing) return null;
  const { backup, escape, coSignerReplacement: replacement } = standing;
  if (backup !== null && escape.kind === "backup" && isEscapeStanding(escape))
    return {
      title: words.wallet.realmsWallet,
      body: warningLine(words.wallet.backup.takingOver(formatDate(escape.readyAt ?? undefined))),
      call: callOf(backupRemoveCall(address, backup)),
      verb: words.wallet.backup.removeNow,
      kind: "danger",
      change: {},
    };
  if (replacement)
    return {
      title: words.wallet.update.title,
      body: read(words.wallet.update.line),
      call: callOf(coSignerReplacement(address, replacement.from, replacement.to)),
      change: {},
    };
  return null;
};

const warningLine = (line: string): UiBox =>
  row([icon(iconUrl("warning"), WARNING_ICON), text(line, TYPE.strong, TONE.ink, { shrink: true })], {
    gap: 12,
    align: "center",
    element: { tag: "div", attributes: { role: "alert" } },
  });
