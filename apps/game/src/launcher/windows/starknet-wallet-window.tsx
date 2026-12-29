import type { SignInOptions } from "@realms-world/identity";
import { useConnect } from "@starknet-react/core";

import { StarknetProvider } from "@/hooks/context/starknet-provider";
import { useWalletAction } from "@/shell/value/use-wallet-action";
import { icon, listRow, TONE, TYPE } from "@/three/ui/ui-kit";
import { text, type UiBox } from "@/three/ui/ui-node";
import { IS_MOBILE } from "@/ui/config";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { STARKNET_WALLETS, WALLET_TO_GET } from "@/ui/modules/identity/starknet-wallets";
import { walletProofForAccount } from "@/ui/modules/identity/wallet-proof";

import { failureText } from "./failure-text";
import { windowBanner, smallWindow } from "./small-window";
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
      banner: windowBanner("dawn-gate", "backpack", words.profile.walletTab),
      title: words.wallet.chooseWallet,
      close: onClose,
      body: () => [
        ...found.map(
          ({ choice, connector }): UiBox =>
            listRow({
              key: choice.id,
              lead: [icon(iconUrl(choice.icon), WALLET_ICON)],
              title: choice.name,
              detail: choice.note || undefined,
              wraps: true,
              end: [wallet.pending === choice.id && text(words.wallet.opening, TYPE.label, TONE.muted)],
              press: () => void wallet.open(connector),
              disabled: wallet.signing,
            }),
        ),
        found.length === 0 && text(words.wallet.noneHere, TYPE.body, TONE.muted),
        !IS_MOBILE && walletToGet(),
        opening && text(words.wallet.nothingOpened, TYPE.label, TONE.muted, { align: "center" }),
        wallet.signing && text(words.wallet.checkWallet, TYPE.label, TONE.muted, { align: "center" }),
        failureText(wallet.error),
      ],
    }),
  );
  return null;
};

const walletToGet = (): UiBox =>
  listRow({
    key: "get",
    lead: [icon(iconUrl(WALLET_TO_GET.icon), WALLET_ICON)],
    title: words.wallet.getWallet(WALLET_TO_GET.name),
    detail: words.wallet.brambleLine,
    wraps: true,
    press: () => window.open(WALLET_TO_GET.site, "_blank", "noopener,noreferrer"),
  });
