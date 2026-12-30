import type { DefaultWallet, NewPasskey } from "@realms-world/identity";
import { useState } from "react";

import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { button, loadingRows, read } from "@/three/ui/ui-kit";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { failureText } from "./failure-text";
import { walletUnread } from "./passkey-window";
import { windowBanner, smallWindow } from "./small-window";
import { type SignedInPlayer, useRecoveryPasskey } from "./use-wallet-change";
import { WalletCodeWindow } from "./wallet-code-window";
import { useSmallWindow } from "./window-slot";

export const WalletRecoveryWindow = ({ onClose }: { onClose: () => void }) => {
  const identity = useIdentitySession();
  const { wallet, failed, retry } = useDefaultWallet();
  if (identity.status === "signed-in" && wallet)
    return <RecoverySteps player={identity.session} wallet={wallet} onClose={onClose} />;
  return <UnreadWallet retry={failed ? retry : null} onClose={onClose} />;
};

const UnreadWallet = ({ retry, onClose }: { retry: (() => void) | null; onClose: () => void }) => {
  useSmallWindow(
    smallWindow({
      banner: windowBanner("dawn-gate", "lock", words.profile.walletTab),
      title: words.wallet.recoverTitle,
      close: onClose,
      body: () => [retry ? walletUnread(retry) : loadingRows(words.wallet.realmsWallet, 2)],
    }),
  );
  return null;
};

const RecoverySteps = ({
  player,
  wallet,
  onClose,
}: {
  player: SignedInPlayer;
  wallet: DefaultWallet;
  onClose: () => void;
}) => {
  const [passkey, setPasskey] = useState<NewPasskey | null>(null);
  if (passkey)
    return (
      <WalletCodeWindow player={player} change={{ kind: "recover", passkey }} onDone={onClose} onClose={onClose} />
    );
  return <NewPasskeyWindow player={player} wallet={wallet} onPasskey={setPasskey} onClose={onClose} />;
};

const NewPasskeyWindow = ({
  player,
  wallet,
  onPasskey,
  onClose,
}: {
  player: SignedInPlayer;
  wallet: DefaultWallet;
  onPasskey: (passkey: NewPasskey) => void;
  onClose: () => void;
}) => {
  const { busy, error, make } = useRecoveryPasskey(player, wallet.credentialId, onPasskey);
  useSmallWindow(
    smallWindow({
      banner: windowBanner("dawn-gate", "lock", words.profile.walletTab),
      title: words.wallet.recoverTitle,
      close: onClose,
      body: () => [
        read(words.wallet.recoverLine),
        failureText(error),
        button(words.wallet.makeNewPasskey, make, {
          kind: "primary",
          size: "large",
          iconUrl: iconUrl("lock"),
          busy: busy ? words.wallet.confirmPasskey : undefined,
        }),
        button(words.cancel, onClose, { size: "large" }),
      ],
    }),
  );
  return null;
};
