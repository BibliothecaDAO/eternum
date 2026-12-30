import { useNavigate } from "react-router-dom";

import { useControllerWallet } from "@/hooks/context/controller-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { linkWalletHref } from "@/shell/profile/settings-route";
import { useStandingPrompt } from "@/shell/standing-prompts";
import { text } from "@/three/ui/ui-node";
import { button, notice, TYPE, TONE } from "@/three/ui/ui-kit";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { useWalletCopy } from "./wallet-tokens-window";
import { MessageCard } from "./message-card";
import { smallWindow, windowBanner } from "./small-window";
import { wholeAddress } from "./whole-address";
import { useSmallWindow } from "./window-slot";

const openMigration = () => window.open("https://controller.realms.party/", "_blank", "noopener,noreferrer");

const migrationLink = () => button(words.wallet.migrate, openMigration, { iconUrl: iconUrl("external-link") });

export const controllerNotice = () =>
  notice({ tint: "warn", line: words.wallet.controllerMove, action: migrationLink() });

export const nftWarning = () =>
  text(words.wallet.controllerNFTs(words.wallet.ready, words.wallet.braavos), TYPE.body, TONE.gold);

export const ControllerDestination = ({ address, close }: { address: string; close: () => void }) => {
  const copy = useWalletCopy(address, words.wallet.copyNewAddress);
  useSmallWindow(
    smallWindow({
      banner: windowBanner("season-citadel", "backpack"),
      title: words.wallet.controllerAssets,
      close,
      body: () => [
        text(words.wallet.controllerDestination, TYPE.body, TONE.ink),
        wholeAddress(address),
        button(copy.label, copy.press, { kind: "primary", iconUrl: copy.iconUrl }),
        copy.failure,
        nftWarning(),
        text(words.wallet.controllerRealms, TYPE.body, TONE.muted),
        text(words.wallet.controllerTransfer, TYPE.body, TONE.ink),
        migrationLink(),
      ],
    }),
  );
  return null;
};

export const ControllerMigration = () => {
  const identity = useIdentitySession();
  const linked = identity.status === "signed-in" ? payoutAddressOf(identity.session.user) : null;
  const controller = useControllerWallet(linked);
  const prompt = useStandingPrompt("controller-migration", controller === true);
  const navigate = useNavigate();
  if (!prompt.open || !controller) return null;
  return (
    <MessageCard
      name="controller-migration"
      title={words.wallet.switchWallet}
      painting="season-citadel"
      medal="backpack"
      close={prompt.close}
      lines={[{ text: words.wallet.controllerMove }, { text: words.wallet.checkPrizes }]}
      rows={[migrationLink()]}
      action={{
        label: words.wallet.changePayout,
        press: () => {
          prompt.close();
          navigate(linkWalletHref("/"));
        },
      }}
    />
  );
};
