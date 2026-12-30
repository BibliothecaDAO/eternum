import { useEffect } from "react";

import { useIdentitySession } from "@/hooks/context/identity-session";
import { useFramePart } from "@/hooks/use-frame-part";
import { tabs } from "@/three/ui/ui-kit";
import { words } from "@/ui/design-system/kit/words";
import { FeedInChat } from "@/ui/features/frontier/hud/frontier-feed";
import type { UiBox } from "@/three/ui/ui-node";
import { useHudNavForm } from "@/ui/features/frontier/hud/hud-places";
import { useSheetSounds } from "@/ui/design-system/kit/front-sounds";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useGameChatRoom } from "@/ui/features/social/realtime-chat/game-chat";
import { GameChatMap } from "@/ui/features/social/realtime-chat/hooks/game-chat-map";
import { useRealtimeChatActions } from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";

import { ChatStand } from "../windows/chat-frame";
import { ChatWindow } from "../windows/chat-window";
import { useChatStrip } from "./chat-strip";
import { useChatKey } from "./use-chat-key";

interface MatchChatProps {
  feed?: {
    showing: boolean;
    unread: number;
    chatUnread: number;
    choose: (key: "chat" | "feed") => void;
  };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const MatchChat = (chat: MatchChatProps) => (
  <GameChatMap>
    <ChatOnTheMap {...chat} />
  </GameChatMap>
);

const ChatOnTheMap = ({ open, onOpenChange, feed }: MatchChatProps) => {
  const isSignedIn = useIdentitySession().status === "signed-in";
  const docked = useHudNavForm() === "desktop";
  const { setShellOpen } = useRealtimeChatActions();
  const { rooms, zoneId } = useGameChatRoom();
  const called = useChatKey(() => onOpenChange(true), isSignedIn);
  const close = () => onOpenChange(false);
  const strip = useChatStrip({
    zoneId,
    feedUnread: feed?.unread,
    sign: iconUrl("chat"),
    isOpen: open,
    press: () => onOpenChange(!open),
  });
  const chatting = open && !feed?.showing;
  useEffect(() => {
    setShellOpen(chatting);
    return () => setShellOpen(false);
  }, [chatting, setShellOpen]);
  return (
    <>
      {docked && !open && <ClosedChat strip={strip} />}
      {open && (
        <ChatStand.Provider value={{ place: "match", docked, called, strip, channels: feed && channelTabs(feed) }}>
          {docked && <OpenedSounds />}
          {feed?.showing ? <FeedInChat onClose={close} /> : <ChatWindow rooms={rooms} onClose={close} />}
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

const channelTabs =
  ({ showing, unread, chatUnread, choose }: NonNullable<MatchChatProps["feed"]>) =>
  (phone: boolean) =>
    tabs<"chat" | "feed">({
      phone,
      label: words.hud.places,
      chosen: showing ? "feed" : "chat",
      choose,
      choices: [
        {
          key: "chat",
          label: words.chatWord,
          badge: chatUnread ? { word: String(chatUnread), label: words.unreadChatMessages(chatUnread) } : undefined,
        },
        {
          key: "feed",
          label: words.events.feed,
          badge: unread ? { word: String(unread), label: words.unreadFeedEvents(unread) } : undefined,
        },
      ],
    });
