import type { DefaultWallet, WalletStanding } from "@realms-world/identity";
import { backupRemoveCall } from "@realms-world/identity/wallet";
import { Suspense, useState } from "react";

import { useDefaultWallet } from "@/hooks/context/default-wallet";
import { readWalletStandingAgain, useWalletStanding } from "@/hooks/context/wallet-standing";
import { windowKit } from "@/three/game-ui/window-kit";
import type { UiChildren } from "@/three/ui/ui-node";
import { shortAddress } from "@/ui/design-system/kit/address";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { words } from "@/ui/design-system/kit/words";
import { callOf } from "@/ui/modules/identity/wallet-send";
import { lazyComponent } from "@/utils/lazy-component";

import { PasskeyWindow, walletUnread } from "./passkey-window";
import { smallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const AddBackup = lazyComponent(() => import("./add-backup"), "AddBackup");

interface BackupWindowProps {
  privyAppId: string | null;
  offered?: boolean;
  onClose: () => void;
}

export const WalletBackupWindow = ({ privyAppId, offered = false, onClose }: BackupWindowProps) => {
  const { wallet, failed, retry } = useDefaultWallet();
  const reading = useWalletStanding();
  const [done, setDone] = useState<string | null>(null);
  if (done !== null)
    return (
      <LineWindow
        body={[windowKit().notice({ tint: "good", iconUrl: courtIcon("check"), line: done })]}
        onClose={onClose}
      />
    );
  if (failed) return <LineWindow body={[walletUnread(retry)]} onClose={onClose} />;
  if (reading.failed) return <LineWindow body={[walletUnread(reading.retry)]} onClose={onClose} />;
  if (!wallet || !reading.standing)
    return <LineWindow body={[windowKit().loadingRows(words.wallet.backup.title, 2)]} onClose={onClose} />;
  return (
    <BackupChange
      wallet={wallet}
      standing={reading.standing}
      privyAppId={privyAppId}
      offered={offered}
      onDone={setDone}
      onClose={onClose}
    />
  );
};

const LineWindow = ({ body, onClose }: { body: UiChildren; onClose: () => void }) => {
  useSmallWindow(
    smallWindow({
      title: words.wallet.backup.title,
      close: onClose,
      body: () => body,
    }),
  );
  return null;
};

const BackupChange = ({
  wallet,
  standing,
  privyAppId,
  offered,
  onDone,
  onClose,
}: Required<BackupWindowProps> & {
  wallet: DefaultWallet;
  standing: WalletStanding;
  onDone: (line: string) => void;
}) => {
  if (standing.takenOver)
    return <LineWindow body={[windowKit().read(words.wallet.backup.takenOver)]} onClose={onClose} />;
  if (standing.backup !== null)
    return <RemoveBackup wallet={wallet} backup={standing.backup} onDone={onDone} onClose={onClose} />;
  if (standing.backupPage === null || privyAppId === null)
    return <LineWindow body={[windowKit().read(words.wallet.backup.closed)]} onClose={onClose} />;
  return (
    <Suspense
      fallback={<LineWindow body={[windowKit().loadingRows(words.wallet.backup.title, 2)]} onClose={onClose} />}
    >
      <AddBackup wallet={wallet} privyAppId={privyAppId} offered={offered} onDone={onDone} onClose={onClose} />
    </Suspense>
  );
};

const RemoveBackup = ({
  wallet,
  backup,
  onDone,
  onClose,
}: {
  wallet: DefaultWallet;
  backup: string;
  onDone: (line: string) => void;
  onClose: () => void;
}) => (
  <PasskeyWindow
    title={words.wallet.backup.removeNow}
    body={[windowKit().read(words.wallet.backup.removeLine(shortAddress(backup)))]}
    calls={[callOf(backupRemoveCall(wallet.address, backup))]}
    change={{}}
    verb={words.wallet.backup.remove}
    kind="danger"
    onLanded={() => {
      onDone(words.wallet.backup.removed(shortAddress(backup)));
      void readWalletStandingAgain(wallet.address);
    }}
    onClose={onClose}
  />
);
