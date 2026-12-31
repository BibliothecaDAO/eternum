import { isSameStarknetAddress } from "@realms-world/identity";
import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { reachMoments } from "@/ui/features/frontier/opening/opening-store";
import { text } from "@/three/ui/ui-node";
import { windowKit } from "@/three/game-ui/window-kit";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { CONTROLLER_MIGRATION_HOST, words } from "@/ui/design-system/kit/words";

import { useWalletCopy } from "./wallet-tokens-window";
import { smallWindow } from "./small-window";
import { wholeAddress } from "./whole-address";
import { useSmallWindow } from "./window-slot";

export const openMigration = () =>
  window.open(`https://${CONTROLLER_MIGRATION_HOST}/`, "_blank", "noopener,noreferrer");

const move = () => {
  openMigration();
  void reachMoments(["controller-site"]);
};

export const ControllerDestination = ({ address, close }: { address: string; close: () => void }) => {
  const { wallet } = useDefaultWallet();
  const realms = wallet && isSameStarknetAddress(wallet.address, address);
  const copy = useWalletCopy(address);
  useSmallWindow(
    smallWindow({
      title: words.wallet.controllerAssets,
      close,
      body: () => [
        text(words.wallet.controllerDestination, windowKit().look.type.body, windowKit().look.tone.ink),
        wholeAddress(address),
        windowKit().button(copy.label, copy.press, { kind: "primary", iconUrl: copy.iconUrl }),
        copy.failure,
        realms && text(words.wallet.controllerTokens, windowKit().look.type.body, windowKit().look.tone.gold),
        windowKit().button(words.wallet.migrate, move, { iconUrl: courtIcon("external-link") }),
      ],
    }),
  );
  return null;
};
