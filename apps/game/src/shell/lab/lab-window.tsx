import type { ComponentType, ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { CodeWindow } from "@/launcher/codes/code-window";
import { InviteWindow } from "@/launcher/hall/invite-window";
import { PlacePage } from "@/launcher/place-page";
import { AppChatWindow } from "@/launcher/windows/chat-window";
import { NewsWindow } from "@/launcher/windows/news-window";
import { PrizeWalletWindow } from "@/launcher/windows/prize-wallet-window";
import { SettingsWindow } from "@/launcher/windows/settings-window";
import { WalletBackupWindow } from "@/launcher/windows/wallet-backup-window";
import { WalletRecoveryWindow } from "@/launcher/windows/wallet-recovery-window";
import { LostPage } from "@/launcher/windows/lost-page";
import { WalletSendWindow } from "@/launcher/windows/wallet-send-window";

import { LAB_PRIVY_APP_ID, LAB_SESSION } from "./app-lab-fixtures";

const LAB_WINDOWS = {
  settings: SettingsWindow,
  chat: AppChatWindow,
  news: NewsWindow,
  send: WalletSendWindow,
  prizes: PrizeWalletWindow,
  recovery: WalletRecoveryWindow,
  backup: (props) => <WalletBackupWindow privyAppId={LAB_PRIVY_APP_ID} {...props} />,
  code: (props) => <CodeWindow owner={LAB_SESSION.user.id} {...props} />,
  invite: (props) => <InviteWindow owner={LAB_SESSION.user.id} {...props} />,
} satisfies Record<string, ComponentType<{ onClose: () => void }>>;

type LabWindowName = keyof typeof LAB_WINDOWS;

const isLabWindow = (name: string): name is LabWindowName => Object.hasOwn(LAB_WINDOWS, name);

export const LabWindow = ({ shown }: { shown?: LabWindowName }) => {
  const { screen, name = shown ?? "" } = useParams();
  const navigate = useNavigate();
  if (!isLabWindow(name)) return <LostPage />;
  const Shown = LAB_WINDOWS[name];
  return (
    <WindowStage>
      <Shown onClose={() => navigate(`/lab/app/${screen}`)} />
    </WindowStage>
  );
};

export const WindowStage = ({ children }: { children: ReactNode }) => (
  <>
    <PlacePage name="home" />
    {children}
  </>
);
