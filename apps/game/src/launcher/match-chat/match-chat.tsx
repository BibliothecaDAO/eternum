import { useEffect } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { useSheetSounds } from "@/ui/features/frontier/use-frame-sheet";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useGameChatRoom } from "@/ui/features/social/realtime-chat/game-chat";
import { GameChatMap } from "@/ui/features/social/realtime-chat/hooks/game-chat-map";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";

import { ChatStand } from "../windows/chat-frame";
import { ChatWindow } from "../windows/chat-window";
import { ChatStrip } from "./chat-strip";
import { useChatKey } from "./use-chat-key";
import { useMapClick } from "./use-map-click";

interface MatchChatProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const MatchChat = ({ open, onOpenChange }: MatchChatProps) => {
  const isSignedIn = useIdentitySession().status === "signed-in";
  const docked = useHudNavForm() === "desktop";
  const { setShellOpen } = useRealtimeChatActions();
  const { rooms, zoneId } = useGameChatRoom();
  const called = useChatKey(() => onOpenChange(true), isSignedIn);
  const close = () => onOpenChange(false);
  useMapClick(close, open && docked);
  useEffect(() => {
    setShellOpen(open);
    return () => setShellOpen(false);
  }, [open, setShellOpen]);
  return (
    <GameChatMap>
      {docked && !open && <ChatStrip zoneId={zoneId} sign={iconUrl("chat")} press={() => onOpenChange(true)} />}
      {open && (
        <ChatStand.Provider value={{ place: "match", docked, called }}>
          {docked && <OpenedSounds />}
          <ChatWindow rooms={rooms} onClose={close} />
        </ChatStand.Provider>
      )}
    </GameChatMap>
  );
};

const OpenedSounds = () => {
  useSheetSounds();
  return null;
};
