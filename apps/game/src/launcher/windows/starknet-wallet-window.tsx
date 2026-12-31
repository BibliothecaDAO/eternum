import type { SignInOptions } from "@realms-world/identity";
import { useConnect } from "@starknet-react/core";

import { StarknetProvider } from "@/hooks/context/starknet-provider";
import { useWalletAction } from "@/shell/value/use-wallet-action";
import { windowKit } from "@/three/game-ui/window-kit";
import { icon } from "@/three/ui/ui-kit";
import { text, type UiBox } from "@/three/ui/ui-node";
import { IS_MOBILE } from "@/ui/config";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import { STARKNET_WALLETS, WALLET_TO_GET } from "@/ui/modules/identity/starknet-wallets";
import { walletProofForAccount } from "@/ui/modules/identity/wallet-proof";

import { failureText } from "./failure-text";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const WALLET_ICON = 34;

interface StarknetWalletWindowProps {
  onProof: (proof: SignInOptions) => void;
  onClose: () => void;
}

export const StarknetWalletWindow = (props: StarknetWalletWindowProps) => (
  <StarknetProvider>
    <WalletChoices {...props} />
  </StarknetProvider>
);

const WalletChoices = ({ onProof, onClose }: StarknetWalletWindowProps) => {
  const { connectors } = useConnect();
  const wallet = useWalletAction("link", async (account, connectorId, provider) =>
    onProof(await walletProofForAccount(account, provider, connectorId)),
  );
  const found = STARKNET_WALLETS.flatMap((choice) => {
    const connector = connectors.find(({ id }) => id === choice.id);
    return connector?.available() ? [{ choice, connector }] : [];
  });
  const opening = wallet.pending !== null && !wallet.signing;
  useSmallWindow(
    smallWindow({
      title: words.wallet.chooseWallet,
      close: onClose,
      body: () => [
        ...found.map(
          ({ choice, connector }): UiBox =>
            windowKit().listRow({
              key: choice.id,
              lead: [icon(courtIcon(choice.icon), WALLET_ICON)],
              title: choice.name,
              detail: words.wallet.extension,
              wraps: true,
              end: [
                wallet.pending === choice.id &&
                  text(words.wallet.opening, windowKit().look.type.label, windowKit().look.tone.muted),
              ],
              press: () => void wallet.open(connector),
              disabled: wallet.signing,
            }),
        ),
        found.length === 0 && text(words.wallet.noneHere, windowKit().look.type.body, windowKit().look.tone.muted),
        !IS_MOBILE && walletToGet(),
        opening &&
          text(words.wallet.nothingOpened, windowKit().look.type.label, windowKit().look.tone.muted, {
            align: "center",
          }),
        wallet.signing &&
          text(words.wallet.checkWallet, windowKit().look.type.label, windowKit().look.tone.muted, { align: "center" }),
        failureText(wallet.error),
      ],
    }),
  );
  return null;
};

const walletToGet = (): UiBox =>
  windowKit().listRow({
    key: "get",
    lead: [icon(courtIcon(WALLET_TO_GET.icon), WALLET_ICON)],
    title: words.wallet.getWallet(WALLET_TO_GET.name),
    detail: words.wallet.brambleLine,
    wraps: true,
    press: () => window.open(WALLET_TO_GET.site, "_blank", "noopener,noreferrer"),
  });
