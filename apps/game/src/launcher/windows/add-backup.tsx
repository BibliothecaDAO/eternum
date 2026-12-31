import { backupProofMessage, type DefaultWallet } from "@realms-world/identity";
import { backupAddCall } from "@realms-world/identity/wallet";
import { useEffect, useState } from "react";

import { readWalletStandingAgain } from "@/hooks/context/wallet-standing";
import { PrivyWallets, useConnectedEthereum } from "@/shell/shop/privy-wallet";
import { windowKit } from "@/three/game-ui/window-kit";
import type { UiChildren } from "@/three/ui/ui-node";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";
import { callOf } from "@/ui/modules/identity/wallet-send";

import { failureText } from "./failure-text";
import { PasskeyWindow } from "./passkey-window";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const ETHEREUM_ONLY = { ethereum: true, solana: false } as const;

interface ProvenBackup {
  backup: string;
  proof: string;
}

interface AddBackupProps {
  wallet: DefaultWallet;
  privyAppId: string;
  offered: boolean;
  onDone: (line: string) => void;
  onClose: () => void;
}

export const AddBackup = ({ privyAppId, ...props }: AddBackupProps) => (
  <PrivyWallets appId={privyAppId} chains={ETHEREUM_ONLY}>
    <BackupSteps {...props} />
  </PrivyWallets>
);

const BackupSteps = ({ wallet, offered, onDone, onClose }: Omit<AddBackupProps, "privyAppId">) => {
  const [proven, setProven] = useState<ProvenBackup | null>(null);
  if (!proven)
    return <ChooseBackup address={wallet.address} offered={offered} onProven={setProven} onClose={onClose} />;
  return (
    <PasskeyWindow
      title={words.wallet.backup.addTitle}
      body={[windowKit().read(words.wallet.backup.confirmLine(shortAddress(proven.backup)))]}
      calls={[callOf(backupAddCall(wallet.address, proven.backup))]}
      change={{ backupProof: proven.proof }}
      onLanded={() => {
        onDone(words.wallet.backup.added);
        void readWalletStandingAgain(wallet.address);
      }}
      onCancel={() => setProven(null)}
      onClose={onClose}
    />
  );
};

const ChooseBackup = ({
  address,
  offered,
  onProven,
  onClose,
}: {
  address: string;
  offered: boolean;
  onProven: (proven: ProvenBackup) => void;
  onClose: () => void;
}) => {
  const { wallet, ready, pick } = useConnectedEthereum();
  const [asking, setAsking] = useState(false);
  const [declined, setDeclined] = useState(false);
  const use = async () => {
    if (!wallet || asking) return;
    setAsking(true);
    setDeclined(false);
    try {
      onProven({ backup: wallet.address, proof: await wallet.sign(backupProofMessage(address)) });
    } catch (cause) {
      console.error("backup_wallet_not_signed", cause);
      setDeclined(true);
    } finally {
      setAsking(false);
    }
  };
  const isLost = offered && ready && !wallet;
  useEffect(() => {
    if (isLost) onClose();
  }, [isLost, onClose]);
  const confirmUse = (verb: string) =>
    windowKit().button(verb, () => void use(), {
      kind: "primary",
      size: "large",
      busy: asking ? words.wallet.checkWallet : undefined,
    });
  const offer = (): UiChildren =>
    wallet
      ? [
          windowKit().read(words.wallet.backup.offer(shortAddress(wallet.address))),
          failureText(declined ? words.wallet.backup.declined : null),
          confirmUse(words.wallet.backup.offerYes),
          windowKit().button(words.wallet.backup.offerNo, onClose, { size: "large", disabled: asking }),
        ]
      : [windowKit().loadingRows(words.wallet.backup.title, 2)];
  const choice = (): UiChildren => [
    windowKit().read(words.wallet.backup.why),
    windowKit().read(words.wallet.backup.care),
    wallet && windowKit().read(words.wallet.backup.connected(shortAddress(wallet.address))),
    failureText(declined ? words.wallet.backup.declined : null),
    wallet
      ? confirmUse(words.wallet.backup.use)
      : windowKit().button(words.wallet.backup.choose, pick, { kind: "primary", size: "large" }),
    wallet && windowKit().button(words.wallet.backup.chooseAnother, pick, { size: "large", disabled: asking }),
  ];
  useSmallWindow(
    smallWindow({
      title: words.wallet.backup.addTitle,
      close: onClose,
      body: offered ? offer : choice,
    }),
  );
  return null;
};
