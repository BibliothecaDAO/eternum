import { useEffect } from "react";
import { create } from "zustand";

import { playSound } from "@/audio/sound-cues";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAppChatRooms } from "@/shell/chat/app-chat-place";
import { placePicture } from "@/ui/design-system/icon-meaning";
import type { UiBox } from "@/three/ui/ui-node";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";

import { useChatStrip } from "../match-chat/chat-strip";
import { useChatKey } from "../match-chat/use-chat-key";
import { useStandingPlace, waitsForAPlace } from "../standing";
import { ChatStand, useAtLowerRight } from "./chat-frame";
import { AppChatWindow } from "./chat-window";

const useChatDock = create<{ open: boolean }>(() => ({ open: false }));

const setDock = (open: boolean): void => {
  if (open === useChatDock.getState().open) return;
  useChatDock.setState({ open });
  playSound(open ? "ui.modal_open" : "ui.modal_close");
};

const openDock = (): void => setDock(true);
export const closeDock = (): void => setDock(false);

const useDocksChat = (): boolean => useHudNavForm() === "desktop";

export const useIsChatOpenBeside = (): boolean => {
  const { open } = useChatDock();
  return useDocksChat() && open;
};

export const LauncherChat = () => useDocksChat() && <ChatAtLowerRight />;

const ChatAtLowerRight = () => {
  const { open } = useChatDock();
  const isUnderTheMist = useStandingPlace(waitsForAPlace);
  const isSignedIn = useIdentitySession().status === "signed-in";
  const called = useChatKey(openDock, isSignedIn);
  const [room] = useAppChatRooms();
  const strip = useChatStrip({
    zoneId: room!.zoneId,
    sign: placePicture("chat"),
    isOpen: open,
    press: open ? closeDock : openDock,
  });
  if (!open) return !isUnderTheMist && <ClosedChat strip={strip} />;
  return (
    <ChatStand.Provider value={{ place: "launcher", docked: true, called, strip }}>
      <AppChatWindow onClose={closeDock} />
    </ChatStand.Provider>
  );
};

const ClosedChat = ({ strip }: { strip: (width: number) => UiBox }) => {
  useAtLowerRight(strip);
  return null;
};

export const AddressedChat = ({ onClose }: { onClose: () => void }) => {
  const docks = useDocksChat();
  return docks ? <DocksAndLeaves leave={onClose} /> : <AppChatWindow onClose={onClose} />;
};

const DocksAndLeaves = ({ leave }: { leave: () => void }) => {
  useEffect(() => {
    openDock();
    leave();
  }, [leave]);
  return null;
};
