import { CHAT_PATH } from "@bibliothecadao/notifications";
import { useEffect } from "react";
import { create } from "zustand";

import { playSound } from "@/audio/sound-cues";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";

import { ChatStand } from "./chat-frame";
import { AppChatWindow } from "./chat-window";

const useChatDock = create<{ open: boolean }>(() => ({ open: false }));

const setDock = (open: boolean): void => {
  if (open === useChatDock.getState().open) return;
  useChatDock.setState({ open });
  playSound(open ? "ui.modal_open" : "ui.modal_close");
};

const closeDock = (): void => setDock(false);

export const useDocksChat = (): boolean => useHudNavForm() === "desktop";

export const useIsChatDocked = (): boolean => {
  const docks = useDocksChat();
  return useChatDock(({ open }) => open) && docks;
};

export const toggleChatDock = (): void => setDock(!useChatDock.getState().open);

export const isChatDoor = (href: string): boolean => href === CHAT_PATH;

const DOCKED = { place: "launcher", docked: true, called: 0 } as const;

export const LauncherChat = () =>
  useIsChatDocked() && (
    <ChatStand.Provider value={DOCKED}>
      <AppChatWindow onClose={closeDock} />
    </ChatStand.Provider>
  );

export const AddressedChat = ({ onClose }: { onClose: () => void }) => {
  const docks = useDocksChat();
  return docks ? <DocksAndLeaves leave={onClose} /> : <AppChatWindow onClose={onClose} />;
};

const DocksAndLeaves = ({ leave }: { leave: () => void }) => {
  useEffect(() => {
    setDock(true);
    leave();
  }, []);
  return null;
};
