import type { ComponentType, ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";

import { PlacePage } from "@/launcher/place-page";
import { ChatWindow } from "@/launcher/windows/chat-window";
import { PrizeWalletWindow } from "@/launcher/windows/prize-wallet-window";
import { SettingsWindow } from "@/launcher/windows/settings-window";
import { WalletRecoveryWindow } from "@/launcher/windows/wallet-recovery-window";
import { WalletSendWindow } from "@/launcher/windows/wallet-send-window";

const LAB_WINDOWS: Record<string, ComponentType<{ onClose: () => void }>> = {
  settings: SettingsWindow,
  chat: ChatWindow,
  send: WalletSendWindow,
  prizes: PrizeWalletWindow,
  recovery: WalletRecoveryWindow,
};

export const LabWindow = () => {
  const { name } = useParams();
  const navigate = useNavigate();
  const Shown = LAB_WINDOWS[name ?? ""];
  const close = () => navigate("../..", { relative: "path" });
  return <WindowStage>{Shown && <Shown onClose={close} />}</WindowStage>;
};

export const WindowStage = ({ children }: { children: ReactNode }) => (
  <>
    <PlacePage name="home" />
    {children}
  </>
);
