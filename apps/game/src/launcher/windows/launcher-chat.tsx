import { useEffect, useRef } from "react";

import { onceOffClosedSheets } from "@/utils/page-layers";
import { useIdentitySession } from "@/hooks/context/identity-session";
import { useAppChatRooms } from "@/shell/chat/app-chat-place";
import { appLook } from "@/three/ui/ui-kit";
import type { UiBox } from "@/three/ui/ui-node";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { useSheetSounds } from "@/ui/design-system/kit/front-sounds";

import { useChatStrip } from "../match-chat/chat-strip";
import { useChatKey } from "../match-chat/use-chat-key";
import { useStandingPlace, waitsForAPlace } from "../standing";
import { ChatStand, useAtLowerRight } from "./chat-frame";
import { AppChatWindow } from "./chat-window";
import { usePageBeneath } from "./page-beneath";
import { closeChat, openChat, toggleChat, useIsChatOpen } from "./place-dock";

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
  const { status } = useIdentitySession();
  const called = useChatKey(openChat, status === "signed-in");
  const [room] = useAppChatRooms();
  const drawStrip = useChatStrip({
    zoneId: room!.zoneId,
    isOpen: open,
    press: toggleChat,
  });
  const strip = (width: number) => drawStrip(width, appLook());
  if (!open) return status !== "loading" && !isUnderTheMist && <ClosedChat strip={strip} />;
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
  const docked = useDocksChat();
  const open = useIsChatOpen();
  const wasOpen = useRef(false);
  const leaveOnce = useRef(leave);
  useEffect(() => {
    if (!docked) {
      leaveOnce.current();
      return openChat;
    }
    openChat();
  }, [docked]);
  useEffect(() => {
    if (docked && wasOpen.current && !open) onceOffClosedSheets(leaveOnce.current);
    wasOpen.current = open;
  }, [docked, open]);
  return null;
};
