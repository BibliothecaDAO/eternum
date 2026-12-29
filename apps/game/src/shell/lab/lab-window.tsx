import type { ComponentType, ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { CodeWindow } from "@/launcher/codes/code-window";
import { PlacePage } from "@/launcher/place-page";
import { AppChatWindow } from "@/launcher/windows/chat-window";
import { OpensChat, useDocksChat } from "@/launcher/windows/launcher-chat";
import { InboxWindow } from "@/launcher/windows/inbox-window";
import { PrizeWalletWindow } from "@/launcher/windows/prize-wallet-window";
import { ReadingWindow } from "@/launcher/windows/reading-window";
import { SettingsWindow } from "@/launcher/windows/settings-window";
import { WalletBackupWindow } from "@/launcher/windows/wallet-backup-window";
import { WalletRecoveryWindow } from "@/launcher/windows/wallet-recovery-window";
import { LostPage } from "@/launcher/windows/lost-page";
import { WalletSendWindow } from "@/launcher/windows/wallet-send-window";

import type { LegalPage } from "../legal-pages";
import { LAB_PRIVY_APP_ID, LAB_SESSION } from "./app-lab-fixtures";

const LabChat = ({ onClose }: { onClose: () => void }) =>
  useDocksChat() ? <OpensChat leave={onClose} /> : <AppChatWindow onClose={onClose} />;

const LAB_WINDOWS = {
  settings: SettingsWindow,
  chat: LabChat,
  inbox: (props) => <InboxWindow tab="gifts" {...props} />,
  news: (props) => <InboxWindow tab="news" {...props} />,
  send: WalletSendWindow,
  prizes: PrizeWalletWindow,
  recovery: WalletRecoveryWindow,
  backup: (props) => <WalletBackupWindow privyAppId={LAB_PRIVY_APP_ID} {...props} />,
  code: (props) => <CodeWindow owner={LAB_SESSION.user.id} {...props} />,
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

export const LabReading = ({ page }: { page: LegalPage }) => {
  const { screen } = useParams();
  const navigate = useNavigate();
  return (
    <WindowStage>
      <ReadingWindow opensAt={page} onClose={() => navigate(`/lab/app/${screen}`)} />
    </WindowStage>
  );
};

export const WindowStage = ({ children }: { children: ReactNode }) => (
  <>
    <PlacePage name="home" />
    {children}
  </>
);
