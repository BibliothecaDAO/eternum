import { useEffect, useRef } from "react";
import { create } from "zustand";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAppChatRooms } from "@/shell/chat/app-chat-place";
import { placePicture } from "@/ui/design-system/icon-meaning";
import type { UiBox } from "@/three/ui/ui-node";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { useSheetSounds } from "@/ui/features/frontier/use-frame-sheet";

import { useChatStrip } from "../match-chat/chat-strip";
import { useChatKey } from "../match-chat/use-chat-key";
import { useStandingPlace, waitsForAPlace } from "../standing";
import { ChatStand, useAtLowerRight } from "./chat-frame";
import { AppChatWindow } from "./chat-window";
import { usePageBeneath } from "./page-beneath";

const useChatOpen = create<{ open: boolean }>(() => ({ open: false }));

const openChat = (): void => useChatOpen.setState({ open: true });
export const closeChat = (): void => useChatOpen.setState({ open: false });
export const toggleChat = (): void => useChatOpen.setState(({ open }) => ({ open: !open }));
export const useIsChatOpen = (): boolean => useChatOpen(({ open }) => open);

export const useChatWith = (): ((player: string) => void) => {
  const { openConversation } = useRealtimeChatActions();
  return (player) => {
    openConversation(player);
    openChat();
  };
};

export const useDocksChat = (): boolean => useHudNavForm() === "desktop";

export const useIsChatOpenBeside = (): boolean => {
  const open = useIsChatOpen();
  return useDocksChat() && open;
};

export const LauncherChat = () => (useDocksChat() ? <ChatAtLowerRight /> : <ChatOverPlace />);

const ChatOverPlace = () => {
  const open = useIsChatOpen();
  const { pathname } = usePageBeneath();
  useEffect(() => {
    return closeChat;
  }, [pathname]);
  return open && <AppChatWindow onClose={closeChat} />;
};

const ChatAtLowerRight = () => {
  const open = useIsChatOpen();
  const isUnderTheMist = useStandingPlace(waitsForAPlace);
  const isSignedIn = useIdentitySession().status === "signed-in";
  const called = useChatKey(openChat, isSignedIn);
  const [room] = useAppChatRooms();
  const strip = useChatStrip({
    zoneId: room!.zoneId,
    sign: placePicture("chat"),
    isOpen: open,
    press: toggleChat,
  });
  if (!open) return !isUnderTheMist && <ClosedChat strip={strip} />;
  return (
    <ChatStand.Provider value={{ place: "launcher", docked: true, called, strip }}>
      <DockedChat />
    </ChatStand.Provider>
  );
};

const DockedChat = () => {
  useSheetSounds();
  return <AppChatWindow onClose={closeChat} />;
};

const ClosedChat = ({ strip }: { strip: (width: number) => UiBox }) => {
  useAtLowerRight(strip);
  return null;
};

export const OpensChat = ({ leave }: { leave: () => void }) => {
  const leaveOnce = useRef(leave);
  useEffect(() => {
    leaveOnce.current();
    return openChat;
  }, []);
  return null;
};
