import { formatDate } from "@bibliothecadao/types";
import { type DefaultWallet, isSameStarknetAddress, type NewPasskey } from "@realms-world/identity";
import { isEscapeStanding } from "@realms-world/identity/wallet";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "@realms-world/value-ledger/payout-wallet";
import { Suspense, useState } from "react";

import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { useIdentitySession, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { useWalletEscape } from "@/hooks/context/wallet-escape";
import { opensThirdPartySignIn } from "@/runtime/distribution-channel";
import { useCurrentSeasonReward } from "@/shell/value/season-reward-context";
import { button, icon, loadingRows, TONE, TYPE, notice } from "@/three/ui/ui-kit";
import { column, row, text, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { lazyComponent } from "@/utils/lazy-component";

import { failureText } from "./failure-text";
import { walletUnread } from "./passkey-window";
import { smallWindow } from "./small-window";
import { type SignedInPlayer, useWalletCreation, type WalletChange } from "./use-wallet-change";
import { WalletCodeWindow } from "./wallet-code-window";
import { WalletRecoveryWindow } from "./wallet-recovery-window";
import { useWalletRow } from "./wallet-tokens-window";
import { useSmallWindow } from "./window-slot";

const StarknetWalletWindow = lazyComponent(() => import("./starknet-wallet-window"), "StarknetWalletWindow");

const HOLD_HOURS = PAYOUT_WALLET_CHANGE_SECONDS / 3600;

type Stage =
  | { kind: "wallet" }
  | { kind: "choose" }
  | { kind: "pick" }
  | { kind: "recover" }
  | { kind: "code"; change: WalletChange };

interface PrizeWalletWindowProps {
  onLinked?: () => void;
  onClose: () => void;
}

export const PrizeWalletWindow = (props: PrizeWalletWindowProps) => {
  const identity = useIdentitySession();
  if (identity.status !== "signed-in") return null;
  return <PrizeWalletStages player={identity.session} {...props} />;
};

const PrizeWalletStages = ({ player, onLinked, onClose }: PrizeWalletWindowProps & { player: SignedInPlayer }) => {
  const linked = payoutAddressOf(player.user);
  const [stage, setStage] = useState<Stage>({ kind: linked === null ? "choose" : "wallet" });
  const code = (change: WalletChange) => setStage({ kind: "code", change });
  const back = () => (linked === null ? onClose() : setStage({ kind: "wallet" }));
  const changed = () => {
    void useIdentitySessionStore.getState().refresh();
    (onLinked ?? onClose)();
  };
  switch (stage.kind) {
    case "recover":
      return <WalletRecoveryWindow onClose={onClose} />;
    case "code":
      return (
        <WalletCodeWindow
          player={player}
          change={stage.change}
          onDone={changed}
          onClose={() => setStage({ kind: linked === null ? "choose" : "wallet" })}
        />
      );
    case "pick":
      return (
        <Suspense fallback={<OpeningWallets onClose={() => setStage({ kind: "choose" })} />}>
          <StarknetWalletWindow
            onProof={(proof) => code({ kind: "link", proof })}
            onClose={() => setStage({ kind: "choose" })}
          />
        </Suspense>
      );
    case "choose":
      return (
        <ChooseWindow
          player={player}
          onCreated={changed}
          onCodeNeeded={(passkey) => code({ kind: "default", passkey })}
          pick={() => setStage({ kind: "pick" })}
          recover={() => setStage({ kind: "recover" })}
          onClose={back}
        />
      );
    case "wallet":
      return (
        <LinkedWindow
          address={linked!}
          replace={() => setStage({ kind: "choose" })}
          unlink={() => code({ kind: "unlink" })}
          recover={() => setStage({ kind: "recover" })}
          onClose={onClose}
        />
      );
  }
};

const OpeningWallets = ({ onClose }: { onClose: () => void }) => {
  useSmallWindow(
    smallWindow({
      title: words.wallet.chooseWallet,
      close: onClose,
      body: () => [loadingRows(words.wallet.opening, 3)],
    }),
  );
  return null;
};

const useLostPasskey = (recover: () => void) => {
  const { wallet } = useDefaultWallet();
  const escape = useWalletEscape(wallet?.address ?? null);
  return (): UiNode | null =>
    wallet && escape && !isEscapeStanding(escape)
      ? button(words.wallet.lostPasskey, recover, { kind: "quiet", iconUrl: iconUrl("help") })
      : null;
};

const ChooseWindow = ({
  player,
  onCreated,
  onCodeNeeded,
  pick,
  recover,
  onClose,
}: {
  player: SignedInPlayer;
  onCreated: () => void;
  onCodeNeeded: (passkey: NewPasskey | undefined) => void;
  pick: () => void;
  recover: () => void;
  onClose: () => void;
}) => {
  const { wallet, failed, retry } = useDefaultWallet();
  const isRealmsLinked = isLinkedRealmsWallet(wallet, payoutAddressOf(player.user));
  const creation = useWalletCreation(player, onCreated, onCodeNeeded);
  const waiting = useWaitingPrize();
  const lostPasskey = useLostPasskey(recover);
  useSmallWindow(
    smallWindow({
      title: words.profile.walletTab,
      close: onClose,
      gap: 16,
      body: () => [
        text(words.wallet.prizesQuestion, TYPE.heading, TONE.gold, { element: { tag: "h2" } }),
        ...waiting,
        failed && walletUnread(retry),
        ...(isRealmsLinked
          ? []
          : [
              answer(words.wallet.realmsWallet, words.wallet.realmsWalletLine),
              button(words.wallet.createWallet, creation.create, {
                kind: "primary",
                size: "large",
                iconUrl: iconUrl("lock"),
                disabled: creation.unknown,
                busy: creation.busy ? words.wallet.confirmPasskey : undefined,
              }),
              failureText(creation.error),
            ]),
        ...(opensThirdPartySignIn()
          ? [
              answer(words.wallet.ownWallet, words.wallet.ownWalletLine),
              button(words.wallet.linkOwnWallet, pick, { size: "large", iconUrl: iconUrl("backpack") }),
            ]
          : []),
        lostPasskey(),
      ],
    }),
  );
  return null;
};

const isLinkedRealmsWallet = (wallet: DefaultWallet | null | undefined, linked: string | null): boolean =>
  !!wallet && linked !== null && isSameStarknetAddress(wallet.address, linked);

const answer = (title: string, line: string): UiNode =>
  column([text(title, TYPE.strong, TONE.ink), text(line, TYPE.body, TONE.muted)], { gap: 4 });

const useWaitingPrize = (): UiChildren => {
  const reward = useCurrentSeasonReward();
  if (reward?.status !== "waiting") return [];
  return [
    notice({
      tint: "gold",
      iconUrl: iconUrl("lords"),
      line: words.seasonReward.waitingPanelNote(formatDate(reward.deadline)),
    }),
    text(words.wallet.newWalletWaits(HOLD_HOURS), TYPE.label, TONE.muted),
  ];
};

const LinkedWindow = ({
  address,
  replace,
  unlink,
  recover,
  onClose,
}: {
  address: string;
  replace: () => void;
  unlink: () => void;
  recover: () => void;
  onClose: () => void;
}) => {
  const { wallet, failed, retry } = useDefaultWallet();
  const isRealms = isLinkedRealmsWallet(wallet, address);
  const hasAnotherChoice = !isRealms || opensThirdPartySignIn();
  const title = isRealms ? words.wallet.realmsWallet : words.wallet.starknetWallet;
  const linkedRow = useWalletRow(address, title);
  const realmsRow = useWalletRow(wallet?.address ?? address, words.wallet.realmsWallet);
  const lostPasskey = useLostPasskey(recover);
  useSmallWindow(
    smallWindow({
      title,
      close: onClose,
      body: () => [
        failed && walletUnread(retry),
        ...linkedRow(),
        text(words.wallet.prizesGoHere, TYPE.body, TONE.muted),
        ...(wallet && !isRealms ? realmsRow() : []),
        row(
          [
            hasAnotherChoice && button(words.wallet.replace, replace, { iconUrl: iconUrl("refresh") }),
            button(words.wallet.unlink, unlink, { kind: "danger", iconUrl: iconUrl("lock") }),
          ],
          { gap: 8, wrap: true },
        ),
        lostPasskey(),
        row(
          [
            icon(iconUrl("clock"), 22),
            text(words.wallet.newWalletPaidAfter(HOLD_HOURS), TYPE.label, TONE.muted, { shrink: true }),
          ],
          { gap: 8, align: "center" },
        ),
      ],
    }),
  );
  return null;
};
