import { useEffect } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useFramePart } from "@/hooks/use-frame-part";
import type { UiBox } from "@/three/ui/ui-node";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { useSheetSounds } from "@/ui/features/frontier/use-frame-sheet";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useGameChatRoom } from "@/ui/features/social/realtime-chat/game-chat";
import { GameChatMap } from "@/ui/features/social/realtime-chat/hooks/game-chat-map";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";

import { ChatStand } from "../windows/chat-frame";
import { ChatWindow } from "../windows/chat-window";
import { useChatStrip } from "./chat-strip";
import { useChatKey } from "./use-chat-key";
import { useMapClick } from "./use-map-click";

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
  const { setShellOpen } = useRealtimeChatActions();
  const { rooms, zoneId } = useGameChatRoom();
  const called = useChatKey(() => onOpenChange(true), isSignedIn);
  const close = () => onOpenChange(false);
  const strip = useChatStrip({ zoneId, sign: iconUrl("chat"), isOpen: open, press: () => onOpenChange(!open) });
  useMapClick(close, open && docked);
  useEffect(() => {
    setShellOpen(open);
    return () => setShellOpen(false);
  }, [open, setShellOpen]);
  return (
    <>
      {docked && !open && <ClosedChat strip={strip} />}
      {open && (
        <ChatStand.Provider value={{ place: "match", docked, called, strip }}>
          {docked && <OpenedSounds />}
          <ChatWindow rooms={rooms} onClose={close} />
        </ChatStand.Provider>
      )}
    </>
  );
};

const ClosedChat = ({ strip }: { strip: (width: number) => UiBox }) => {
  useFramePart("chat", { build: ({ width }) => strip(width) });
  return null;
};

const OpenedSounds = () => {
  useSheetSounds();
  return null;
};
