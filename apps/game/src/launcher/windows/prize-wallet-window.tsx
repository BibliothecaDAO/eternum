import { iconUrl } from "@/ui/design-system/icon-meaning";
import { formatDate } from "@bibliothecadao/types";
import { type DefaultWallet, isSameStarknetAddress, type NewPasskey } from "@realms-world/identity";
import { isEscapeStanding, isRecoveryStanding } from "@realms-world/identity/wallet";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "@realms-world/value-ledger/payout-wallet";
import { Suspense, useState } from "react";

import { useControllerWallet } from "@/hooks/context/controller-wallet";
import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { useIdentitySession, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { useWalletEscape } from "@/hooks/context/wallet-escape";
import { opensThirdPartySignIn } from "@/runtime/distribution-channel";
import { useAccountOpening } from "@/shell/standing-prompts";
import { reachMoments } from "@/ui/features/frontier/opening/opening-store";
import { lordsTextOf } from "@/shell/value/ledger";
import { useCurrentSeasonReward } from "@/shell/value/season-reward-context";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { column, row, text, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import { lazyComponent } from "@/utils/lazy-component";

import { ControllerDestination, openMigration } from "./controller-migration";
import { failureText } from "./failure-text";
import { walletUnread } from "./passkey-window";
import { smallWindow } from "./small-window";
import { type SignedInPlayer, useGameAccess, useWalletCreation, type WalletChange } from "./use-wallet-change";
import { WalletAlert } from "./wallet-alert";
import { WalletCodeWindow } from "./wallet-code-window";
import { WalletRecoveryWindow } from "./wallet-recovery-window";
import { useWalletRow } from "./wallet-tokens-window";
import { useSmallWindow } from "./window-slot";

const StarknetWalletWindow = lazyComponent(() => import("./starknet-wallet-window"), "StarknetWalletWindow");

const HOLD_HOURS = PAYOUT_WALLET_CHANGE_SECONDS / 3600;

type Stage =
  | { kind: "wallet" }
  | { kind: "destination"; address: string }
  | { kind: "choose" }
  | { kind: "pick" }
  | { kind: "recover" }
  | { kind: "cancel-recovery" }
  | { kind: "code"; change: WalletChange };

interface PrizeWalletWindowProps {
  replacing?: boolean;
  onLinked?: () => void;
  onClose: () => void;
}

export const PrizeWalletWindow = (props: PrizeWalletWindowProps) => {
  const identity = useIdentitySession();
  if (identity.status !== "signed-in") return null;
  return <PrizeWalletStages player={identity.session} {...props} />;
};

const PrizeWalletStages = ({
  player,
  onLinked,
  onClose,
  replacing,
}: PrizeWalletWindowProps & { player: SignedInPlayer }) => {
  const linked = payoutAddressOf(player.user);
  const controller = useControllerWallet(linked);
  const reached = useAccountOpening()?.reached;
  const returning = reached?.has("controller-migration") && !reached.has("controller-site");
  const migrating = !!controller || (!linked && !!returning);
  const [stage, setStage] = useState<Stage>({ kind: replacing || linked === null ? "choose" : "wallet" });
  const code = (change: WalletChange) => setStage({ kind: "code", change });
  const back = () => (replacing || linked === null ? onClose() : setStage({ kind: "wallet" }));
  const finish = onLinked ?? onClose;
  const destination = (address: string) => setStage({ kind: "destination", address });
  const changed = (address?: string) => {
    if (controller) void reachMoments(["controller-migration"]);
    void useIdentitySessionStore.getState().refresh();
    if (address && migrating) return destination(address);
    finish();
  };
  const recovery = {
    start: () => setStage({ kind: "recover" }),
    cancel: () => setStage({ kind: "cancel-recovery" }),
  };
  switch (stage.kind) {
    case "destination":
      return <ControllerDestination address={stage.address} close={finish} />;
    case "recover":
      return <WalletRecoveryWindow onClose={onClose} />;
    case "cancel-recovery":
      return <WalletAlert onClose={back} />;
    case "code":
      return (
        <WalletCodeWindow
          player={player}
          change={stage.change}
          onDone={changed}
          onClose={() => setStage({ kind: replacing || linked === null ? "choose" : "wallet" })}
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
          migrating={migrating}
          onCreated={changed}
          onCodeNeeded={(passkey) => code({ kind: "default", passkey })}
          pick={() => setStage({ kind: "pick" })}
          recovery={recovery}
          onClose={back}
        />
      );
    case "wallet":
      return (
        <LinkedWindow
          player={player}
          address={linked!}
          controller={controller}
          resume={returning && controller === false ? () => destination(linked!) : undefined}
          replace={() => setStage({ kind: "choose" })}
          unlink={() => code({ kind: "unlink" })}
          recovery={recovery}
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
      body: () => [windowKit().loadingRows(words.wallet.opening, 3)],
    }),
  );
  return null;
};

interface Recovery {
  start: () => void;
  cancel: () => void;
}

const useRecoveryButton = ({ start, cancel }: Recovery) => {
  const { wallet } = useDefaultWallet();
  const escape = useWalletEscape(wallet?.address ?? null);
  return (): UiNode | null => {
    if (!wallet || !escape) return null;
    if (isRecoveryStanding(escape))
      return windowKit().button(words.wallet.cancelRecovery, cancel, { kind: "danger", iconUrl: iconUrl("warning") });
    return isEscapeStanding(escape)
      ? null
      : windowKit().button(words.wallet.lostPasskey, start, { kind: "quiet", iconUrl: iconUrl("help") });
  };
};

const ChooseWindow = ({
  player,
  onCreated,
  migrating,
  onCodeNeeded,
  pick,
  recovery,
  onClose,
}: {
  player: SignedInPlayer;
  onCreated: (address: string) => void;
  migrating: boolean;
  onCodeNeeded: (passkey: NewPasskey | undefined) => void;
  pick: () => void;
  recovery: Recovery;
  onClose: () => void;
}) => {
  const { wallet, failed, retry } = useDefaultWallet();
  const isRealmsLinked = isLinkedRealmsWallet(wallet, payoutAddressOf(player.user));
  const creation = useWalletCreation(player, onCreated, onCodeNeeded);
  const waiting = useWaitingPrize();
  const recoveryButton = useRecoveryButton(recovery);
  useSmallWindow(
    smallWindow({
      title: words.profile.walletTab,
      close: onClose,
      gap: 16,
      body: () => [
        text(words.wallet.prizesQuestion, windowKit().look.type.heading, windowKit().look.tone.gold, {
          element: { tag: "h2" },
        }),
        ...waiting,
        migrating && text(words.wallet.controllerNFTs, windowKit().look.type.body, windowKit().look.tone.gold),
        failed && walletUnread(retry),
        ...(isRealmsLinked
          ? []
          : [
              answer(words.wallet.realmsWallet, words.wallet.realmsWalletLine),
              windowKit().button(words.wallet.createWallet, creation.create, {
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
              windowKit().button(words.wallet.linkOwnWallet, pick, { size: "large", iconUrl: iconUrl("backpack") }),
            ]
          : []),
        recoveryButton(),
      ],
    }),
  );
  return null;
};

const isLinkedRealmsWallet = (wallet: DefaultWallet | null | undefined, linked: string | null): boolean =>
  !!wallet && linked !== null && isSameStarknetAddress(wallet.address, linked);

const answer = (title: string, line: string): UiNode =>
  column(
    [
      text(title, windowKit().look.type.strong, windowKit().look.tone.ink),
      text(line, windowKit().look.type.body, windowKit().look.tone.muted),
    ],
    { gap: 4 },
  );

const useWaitingPrize = (): UiChildren => {
  const reward = useCurrentSeasonReward();
  if (reward?.status !== "waiting") return [];
  return [
    windowKit().notice({
      tint: "gold",
      iconUrl: iconUrl("lords"),
      line: words.seasonReward.waitingPanelNote(lordsTextOf(reward.lords), formatDate(reward.deadline)),
    }),
    text(words.wallet.newWalletWaits(HOLD_HOURS), windowKit().look.type.label, windowKit().look.tone.muted),
  ];
};

const LinkedWindow = ({
  player,
  address,
  controller,
  resume,
  replace,
  unlink,
  recovery,
  onClose,
}: {
  player: SignedInPlayer;
  address: string;
  controller: boolean | undefined;
  resume?: () => void;
  replace: () => void;
  unlink: () => void;
  recovery: Recovery;
  onClose: () => void;
}) => {
  const { wallet, failed, retry } = useDefaultWallet();
  const game = useGameAccess(player, !!wallet);
  const isRealms = isLinkedRealmsWallet(wallet, address);
  const hasAnotherChoice = !isRealms || opensThirdPartySignIn();
  const title = controller
    ? words.wallet.controller
    : isRealms
      ? words.wallet.realmsWallet
      : words.wallet.starknetWallet;
  const linkedRow = useWalletRow(address, title, controller === false);
  const realmsRow = useWalletRow(wallet?.address ?? address, words.wallet.realmsWallet);
  const recoveryButton = useRecoveryButton(recovery);
  useSmallWindow(
    smallWindow({
      title,
      close: onClose,
      body: () => [
        failed && walletUnread(retry),
        ...linkedRow(),
        text(
          controller ? words.wallet.controllerPayout : words.wallet.prizesGoHere,
          windowKit().look.type.body,
          windowKit().look.tone.muted,
        ),
        resume && windowKit().button(words.wallet.controllerAssets, resume, { iconUrl: iconUrl("backpack") }),
        ...(wallet && !isRealms && !controller ? realmsRow() : []),
        row(
          [
            hasAnotherChoice &&
              windowKit().button(words.wallet.replace, replace, {
                kind: controller ? "primary" : "secondary",
                iconUrl: iconUrl("refresh"),
              }),
            windowKit().button(words.wallet.unlink, unlink, {
              kind: controller ? "secondary" : "danger",
              iconUrl: iconUrl("lock"),
            }),
          ],
          { gap: 8, wrap: true },
        ),
        controller &&
          windowKit().button(words.wallet.migrationSite, openMigration, {
            kind: "bare",
            iconUrl: iconUrl("external-link"),
          }),
        recoveryButton(),
        game.access &&
          (!game.access.enabled || game.access.devices.length > 0) &&
          windowKit().read(words.wallet.gameScope),
        game.access &&
          !game.access.enabled &&
          windowKit().button(words.wallet.enableGame, () => game.change(), { disabled: game.busy }),
        ...(game.access?.devices ?? []).map((device) =>
          windowKit().button(words.wallet.revokeGame(device.slice(-8)), () => game.change(device), {
            kind: "danger",
            disabled: game.busy,
          }),
        ),
        failureText(game.error),
        row(
          [
            icon(iconUrl("clock"), 22),
            text(
              words.wallet.newWalletPaidAfter(HOLD_HOURS),
              windowKit().look.type.label,
              windowKit().look.tone.muted,
              { shrink: true },
            ),
          ],
          { gap: 8, align: "center" },
        ),
      ],
    }),
  );
  return null;
};
