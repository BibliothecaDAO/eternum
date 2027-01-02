import { useEffect } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useFramePart } from "@/hooks/use-frame-part";
import { useKeyboardHeight } from "@/hooks/use-keyboard-inset";

import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { useSheetSounds } from "@/ui/design-system/kit/front-sounds";
import { useGameChatRoom } from "@/ui/features/social/realtime-chat/game-chat";
import { GameChatMap } from "@/ui/features/social/realtime-chat/hooks/game-chat-map";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";

import { ChatStand } from "../windows/chat-frame";
import { ChatWindow } from "../windows/chat-window";
import { useChatStrip } from "./chat-strip";
import { useChatKey } from "./use-chat-key";

interface MatchChatProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const MatchChat = (chat: MatchChatProps) => (
  <GameChatMap>
    <ChatOnTheMap {...chat} />
  </GameChatMap>
);

const ChatOnTheMap = ({ open, onOpenChange }: MatchChatProps) => {
  const isSignedIn = useIdentitySession().status === "signed-in";
  const docked = useHudNavForm() === "desktop";
  const isTyping = useKeyboardHeight() > 0;
  const { setShellOpen } = useRealtimeChatActions();
  const { rooms, zoneId } = useGameChatRoom();
  const called = useChatKey(() => onOpenChange(true), isSignedIn);
  const close = () => onOpenChange(false);
  const strip = useChatStrip({ zoneId, isOpen: open, press: () => onOpenChange(!open) });
  useEffect(() => {
    setShellOpen(open);
    return () => setShellOpen(false);
  }, [open, setShellOpen]);
  return (
    <>
      {docked && !open && !isTyping && <ClosedChat strip={strip} />}
      {open && (
        <ChatStand.Provider value={{ place: "match", docked, called, matchStrip: isTyping ? undefined : strip }}>
          {docked && <OpenedSounds />}
          <ChatWindow rooms={rooms} onClose={close} />
        </ChatStand.Provider>
      )}
    </>
  );
};

const ClosedChat = ({ strip }: { strip: ReturnType<typeof useChatStrip> }) => {
  useFramePart("chat", { build: ({ width, look }) => strip(width, look) });
  return null;
};

const OpenedSounds = () => {
  useSheetSounds();
  return null;
};
