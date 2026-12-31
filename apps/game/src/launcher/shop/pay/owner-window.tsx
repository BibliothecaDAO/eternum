import { useConnect } from "@starknet-react/core";
import { useState } from "react";

import { useUncertainSend } from "@/shell/value/passkey-send";
import { type OwnerSendAsk, useOwnerSend } from "@/shell/value/use-owner-send";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { text, type UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import { STARKNET_WALLETS } from "@/ui/modules/identity/starknet-wallets";

import { failureText } from "../../windows/failure-text";
import { PendingSend } from "../../windows/passkey-window";
import { shopWindow } from "../shop-window";
import { RefusedWindow } from "./refused-window";
import { WaitingWindow } from "./waiting-window";

const WALLET_ICON = 34;
const AVNU_SWAP = "https://app.avnu.fi/en";

interface OwnerWindowProps extends Omit<OwnerSendAsk, "onUnconfirmed"> {
  title: string;
  product: string;
  body: UiChildren;
  verb: string;
  onClose: () => void;
}

export const OwnerWindow = (props: OwnerWindowProps) => {
  const { title, owner, onSent, onLanded, onClose } = props;
  const uncertain = useUncertainSend(owner);
  switch (uncertain.state.kind) {
    case "checking":
      return <WaitingWindow title={title} line={words.fragmentsPage.walletPending} onClose={onClose} />;
    case "pending":
      return <PendingSend title={title} uncertain={uncertain} onSent={onSent} onLanded={onLanded} onClose={onClose} />;
    case "clear":
      return (
        <OwnerPays {...props} lastFailed={uncertain.state.lastFailed} onUnconfirmed={() => void uncertain.check()} />
      );
  }
};

const OwnerPays = ({
  title,
  product,
  body,
  verb,
  lastFailed,
  onClose,
  ...asked
}: OwnerWindowProps & OwnerSendAsk & { lastFailed: boolean }) => {
  const { connectors } = useConnect();
  const { holder, wallet, outcome, isHeld } = useOwnerSend(asked);
  const refusal = wallet.error ?? (outcome?.kind === "refused" ? outcome.reason : null);
  const [setAside, putAside] = useState<string | null>(null);
  if (refusal === null && setAside !== null) putAside(null);
  if (holder && refusal !== null && refusal !== setAside)
    return (
      <RefusedWindow
        title={product}
        line={refusal}
        again={() => void wallet.open(holder)}
        other={{ word: words.fragmentsPage.walletPay.pick, press: () => putAside(refusal) }}
        onClose={onClose}
      />
    );
  return (
    <OwnerQuestion
      title={title}
      onClose={onClose}
      body={[
        ...body,
        failureText(lastFailed && refusal === null ? words.value.lastSendFailed : null),
        outcome?.kind === "no-strk" &&
          windowKit().notice({
            tint: "warn",
            iconUrl: courtIcon("strk"),
            line: words.value.noStrk,
            action: windowKit().button(
              words.value.swapOnAvnu,
              () => void window.open(AVNU_SWAP, "_blank", "noopener,noreferrer"),
            ),
          }),
        ...actionNodes(),
      ]}
    />
  );

  function actionNodes(): UiChildren {
    if (holder === undefined) return [windowKit().loadingRows(words.fragmentsPage.walletPending, 1)];
    const isOpening = wallet.pending !== null && !wallet.signing;
    if (holder === null)
      return [
        text(words.wallet.chooseWallet, windowKit().look.type.label, windowKit().look.tone.muted),
        ...STARKNET_WALLETS.flatMap((choice) => {
          const connector = connectors.find(({ id }) => id === choice.id);
          return connector?.available()
            ? [
                windowKit().listRow({
                  key: choice.id,
                  lead: [icon(courtIcon(choice.icon), WALLET_ICON)],
                  title: choice.name,
                  detail: wallet.pending === choice.id ? words.wallet.opening : undefined,
                  press: () => void wallet.open(connector),
                  disabled: wallet.signing || isHeld,
                }),
              ]
            : [];
        }),
        isOpening &&
          text(words.wallet.nothingOpened, windowKit().look.type.label, windowKit().look.tone.muted, {
            align: "center",
          }),
        failureText(refusal),
      ];
    return [
      isOpening &&
        text(words.wallet.checkWallet, windowKit().look.type.label, windowKit().look.tone.muted, { align: "center" }),
      windowKit().button(verb, () => void wallet.open(holder), {
        kind: "send",
        size: "large",
        busy:
          outcome?.kind === "confirming"
            ? words.value.confirming
            : wallet.signing || isHeld
              ? words.wallet.checkWallet
              : undefined,
      }),
    ];
  }
};

const OwnerQuestion = ({ title, body, onClose }: { title: string; body: UiChildren; onClose: () => void }) => {
  return shopWindow({ title, close: onClose, body: () => body });
};
