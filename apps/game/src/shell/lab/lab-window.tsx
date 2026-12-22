import type { ComponentType, ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { PlacePage } from "@/launcher/place-page";
import { ChatWindow } from "@/launcher/windows/chat-window";
import { NewsWindow } from "@/launcher/windows/news-window";
import { PrizeWalletWindow } from "@/launcher/windows/prize-wallet-window";
import { SettingsWindow } from "@/launcher/windows/settings-window";
import { WalletRecoveryWindow } from "@/launcher/windows/wallet-recovery-window";
import { LostPage } from "@/launcher/windows/lost-page";
import { WalletSendWindow } from "@/launcher/windows/wallet-send-window";

const LAB_WINDOWS = {
  settings: SettingsWindow,
  chat: ChatWindow,
  news: NewsWindow,
  send: WalletSendWindow,
  prizes: PrizeWalletWindow,
  recovery: WalletRecoveryWindow,
} satisfies Record<string, ComponentType<{ onClose: () => void }>>;

type LabWindowName = keyof typeof LAB_WINDOWS;

const isLabWindow = (name: string): name is LabWindowName => Object.hasOwn(LAB_WINDOWS, name);

export const LabWindow = ({ opens }: { opens?: LabWindowName }) => {
  const { screen, name = opens ?? "" } = useParams();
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
