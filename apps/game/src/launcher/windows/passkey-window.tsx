import type { DefaultWallet } from "@realms-world/identity";
import type { Call } from "starknet";

import { useOwnWallet } from "@/hooks/context/default-wallet";
import { lordsCentsTextOf } from "@/shell/value/ledger";
import {
  type PasskeySendAsk,
  type SendHold,
  usePasskeySend,
  useSendAgain,
  useUncertainSend,
} from "@/shell/value/passkey-send";
import { button, loadingRows, TONE, TYPE, notice } from "@/three/ui/ui-kit";
import type { UiButtonKind } from "@/three/ui/ui-look";
import { text, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { WalletChangeProof, WalletFee } from "@/ui/modules/identity/wallet-send";

import { failureText } from "./failure-text";
import { windowBanner, smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

interface PasskeyQuestion {
  title: string;
  body: UiChildren;
  calls: Call[];
  verb?: string;
  kind?: UiButtonKind;
  onLanded: () => void;
  onSent?: (hash: string) => void;
  onLost?: () => void;
  hold?: SendHold;
  lordsBought?: bigint;
  change?: WalletChangeProof;
  onCancel?: () => void;
  onClose: () => void;
}

export const PasskeyWindow = (question: PasskeyQuestion) => {
  const { wallet, failed, retry } = useOwnWallet();
  if (wallet) return <OwnerQuestion key={wallet.address} wallet={wallet} {...question} />;
  return <WaitingQuestion {...question} retry={failed ? retry : null} />;
};

const WaitingQuestion = ({ title, body, onClose, retry }: PasskeyQuestion & { retry: (() => void) | null }) => {
  useSmallWindow(
    smallWindow({
      banner: windowBanner("dawn-gate", "lock", words.profile.walletTab),
      title,
      close: onClose,
      body: () => [...body, retry ? walletUnread(retry) : loadingRows(words.wallet.pricing, 1)],
    }),
  );
  return null;
};

export const walletUnread = (retry: () => void): UiNode =>
  notice({ tint: "bad", line: words.wallet.walletUnread, action: button(words.wallet.tryAgain, retry), urgent: true });

const OwnerQuestion = ({ wallet, ...question }: PasskeyQuestion & { wallet: DefaultWallet }) => {
  const uncertain = useUncertainSend(wallet.address);
  switch (uncertain.state.kind) {
    case "checking":
      return <WaitingQuestion {...question} retry={null} />;
    case "pending":
      return <PendingSend {...question} uncertain={uncertain} />;
    case "clear":
      return (
        <ReadyQuestion
          {...question}
          wallet={wallet}
          lastFailed={uncertain.state.lastFailed}
          onUnconfirmed={() => {
            question.onLost?.();
            void uncertain.check();
          }}
        />
      );
  }
};

export const PendingSend = ({
  title,
  uncertain,
  onLanded,
  onSent,
  onClose,
}: Pick<PasskeyQuestion, "title" | "onLanded" | "onSent" | "onClose"> & {
  uncertain: ReturnType<typeof useUncertainSend>;
}) => {
  const { busy, error, again } = useSendAgain(uncertain, onLanded, onSent);
  useSmallWindow(
    smallWindow({
      banner: windowBanner("dawn-gate", "lock", words.profile.walletTab),
      title,
      close: onClose,
      body: () => [
        notice({ tint: "gold", line: words.value.onItsWay }),
        failureText(error),
        button(words.value.checkAgain, () => void uncertain.check(), {
          kind: "primary",
          iconUrl: iconUrl("refresh"),
          disabled: busy,
        }),
        again && button(words.value.sendAgain, again, { busy: busy ? words.value.confirming : undefined }),
      ],
    }),
  );
  return null;
};

const ReadyQuestion = ({
  title,
  body,
  verb = words.wallet.confirmPasskey,
  kind = "primary",
  lastFailed,
  onCancel,
  onClose,
  ...asked
}: PasskeyQuestion & PasskeySendAsk & { lastFailed: boolean }) => {
  const send = usePasskeySend(asked);
  useSmallWindow(
    smallWindow({
      banner: windowBanner("dawn-gate", "lock", words.profile.walletTab),
      title,
      close: onClose,
      body: () => [
        ...body,
        failureText(lastFailed && send.state.kind === "ready" ? words.value.lastSendFailed : null),
        ...confirmNodes(send, verb, kind),
        onCancel && button(words.cancel, onCancel, { size: "large" }),
      ],
    }),
  );
  return null;
};

const confirmNodes = (
  { priced, state, isHeld, confirm, priceAgain }: ReturnType<typeof usePasskeySend>,
  verb: string,
  kind: UiButtonKind,
): UiChildren => {
  if (priced.kind === "short" || priced.kind === "unpriced")
    return [
      failureText(
        priced.kind === "short" ? words.wallet.leaveForFee(lordsCentsTextOf(priced.fee.max, "up")) : priced.line,
      ),
      button(words.wallet.tryAgain, priceAgain, { kind: "primary", size: "large", iconUrl: iconUrl("refresh") }),
    ];
  return [
    failureText(state.kind === "failed" ? state.line : null),
    priced.kind === "priced" && feeLine(priced.fee),
    button(verb, confirm, { kind, size: "large", busy: busyWord(priced.kind, state.kind, isHeld) }),
  ];
};

const busyWord = (
  priced: "pricing" | "priced",
  state: ReturnType<typeof usePasskeySend>["state"]["kind"],
  isHeld: boolean,
): string | undefined => {
  if (priced === "pricing") return words.wallet.pricing;
  if (state === "signing") return words.wallet.confirmPasskey;
  if (state === "confirming") return words.value.confirming;
  return isHeld ? words.wallet.checkWallet : undefined;
};

const feeLine = (fee: WalletFee | null): UiNode =>
  text(
    fee
      ? words.wallet.networkFee(lordsCentsTextOf(fee.estimated, "up"), lordsCentsTextOf(fee.max, "up"))
      : words.wallet.feeSponsored,
    TYPE.label,
    TONE.muted,
    { align: "center" },
  );
