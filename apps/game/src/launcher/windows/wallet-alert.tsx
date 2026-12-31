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
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import { callOf, type WalletChangeProof } from "@/ui/modules/identity/wallet-send";

import { PasskeyWindow } from "./passkey-window";

const WARNING_ICON = 32;

interface WalletAsk {
  id: string;
  title: string;
  body: UiNode;
  call: Call;
  verb?: string;
  kind?: "primary" | "danger";
  change?: WalletChangeProof;
}

export const WalletAlert = ({ onClose }: { onClose?: () => void }) => {
  const address = useOwnWallet().wallet?.address ?? null;
  const escape = useWalletEscape(address);
  const { standing } = useWalletStanding();
  const [closedAsk, setClosedAsk] = useState<string | null>(null);
  const ask = address === null ? null : (recoveryAsk(address, escape) ?? standingAsk(address, standing));
  if (address === null || ask === null || ask.id === closedAsk) return null;
  return (
    <PasskeyWindow
      key={ask.id}
      title={ask.title}
      body={[ask.body]}
      calls={[ask.call]}
      change={ask.change}
      verb={ask.verb}
      kind={ask.kind}
      onLanded={() => void readWalletStandingAgain(address).then(onClose)}
      onClose={onClose ?? (() => setClosedAsk(ask.id))}
    />
  );
};

const recoveryAsk = (address: string, escape: ReturnType<typeof useWalletEscape>): WalletAsk | null =>
  escape && isRecoveryStanding(escape)
    ? {
        id: `recovery:${address}:${escape.readyAt}`,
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
      id: `backup:${address}:${escape.readyAt}`,
      title: words.wallet.realmsWallet,
      body: warningLine(words.wallet.backup.takingOver(formatDate(escape.readyAt ?? undefined))),
      call: callOf(backupRemoveCall(address, backup)),
      verb: words.wallet.backup.removeNow,
      kind: "danger",
      change: {},
    };
  if (replacement)
    return {
      id: `update:${address}:${replacement.to}`,
      title: words.wallet.update.title,
      body: windowKit().read(words.wallet.update.line),
      call: callOf(coSignerReplacement(address, replacement.from, replacement.to)),
      change: {},
    };
  return null;
};

const warningLine = (line: string): UiBox =>
  row(
    [
      icon(courtIcon("warning"), WARNING_ICON),
      text(line, windowKit().look.type.strong, windowKit().look.tone.ink, { shrink: true }),
    ],
    {
      gap: 12,
      align: "center",
      element: { tag: "div", attributes: { role: "alert" } },
    },
  );
