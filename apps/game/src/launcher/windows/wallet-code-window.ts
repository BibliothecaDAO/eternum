import { useEmailCode } from "@/shell/profile/email-code";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import type { UiChildren } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";

import { emailCodeNodes } from "./email-code-nodes";
import { smallWindow } from "./small-window";
import { changeRefusal, type SignedInPlayer, useSpendCode, type WalletChange } from "./use-wallet-change";
import { useSmallWindow } from "./window-slot";

const WALLET_ICON = 32;
const TITLES: Record<WalletChange["kind"], string> = {
  get link() {
    return words.wallet.linkOwnWallet;
  },
  get unlink() {
    return words.wallet.unlinkTitle;
  },
  get default() {
    return words.wallet.createWallet;
  },
  get recover() {
    return words.wallet.recoverTitle;
  },
};

export const WalletCodeWindow = ({
  player,
  change,
  onDone,
  onClose,
}: {
  player: SignedInPlayer;
  change: WalletChange;
  onDone: (address?: string) => void;
  onClose: () => void;
}) => {
  const spend = useSpendCode(player, change);
  const entry = useEmailCode(
    player.user.email,
    async (code) => onDone(await spend(code)),
    (cause) => changeRefusal(change, cause),
  );
  useSmallWindow(
    smallWindow({
      title: TITLES[change.kind],
      close: onClose,
      gap: 16,
      body: (width) => [
        ...whatChanges(change),
        ...emailCodeNodes(entry, width),
        entry.busy && change.kind === "link" && windowKit().notice({ tint: "accent", line: words.wallet.checkWallet }),
      ],
    }),
  );
  return null;
};

const whatChanges = (change: WalletChange): UiChildren => {
  if (change.kind === "unlink") return [windowKit().notice({ tint: "gold", line: words.wallet.nothingPaysOut })];
  if (change.kind !== "link") return [];
  return [
    windowKit().listRow({
      key: "wallet",
      lead: [icon(courtIcon("backpack"), WALLET_ICON)],
      title: words.wallet.starknetWallet,
      detail: shortAddress(change.proof.address),
    }),
  ];
};
