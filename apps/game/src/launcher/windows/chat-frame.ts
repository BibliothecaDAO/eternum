import { button, tabs, TONE, TYPE, notice } from "@/three/ui/ui-kit";
import { column, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { words } from "@/ui/design-system/kit/words";
import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { MESSAGES_TAB } from "@/ui/features/social/realtime-chat/hooks/use-shown-place";
import type { ChatRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";
import { directUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { smallWindow, type SmallWindow } from "./small-window";

const MOST_HEIGHT = 580;

export const useChatTabs = (rooms: readonly ChatRoom[], shown: string | null): (() => UiBox) => {
  const actions = useRealtimeChatActions();
  const zones = useRealtimeChatSelector((state) => state.worldZones);
  const unread = useRealtimeChatSelector(directUnread);
  const tab = (key: string, label: string, count: number) => ({
    key,
    label,
    badge: count > 0 ? { word: String(count), label: `${count} ${words.chat.unread}` } : undefined,
  });
  return () =>
    tabs({
      label: words.chat.chat,
      face: "boxed",
      choices: [
        ...rooms.map((room) => tab(room.zoneId, room.label, zones[room.zoneId]?.unreadCount ?? 0)),
        tab(MESSAGES_TAB, words.chat.messages, unread),
      ],
      chosen: shown,
      choose: (key) => (key === MESSAGES_TAB ? actions.showMessages() : actions.showRoom(key)),
    });
};

export const chatWindow = ({
  title,
  name = title,
  close,
  head,
  list,
  latest,
  foot,
}: {
  title: string;
  name?: string;
  close: () => void;
  head?: () => UiNode;
  list: UiChildren;
  latest?: { nearOldest?: () => void };
  foot: () => UiChildren;
}): SmallWindow =>
  smallWindow({
    title,
    close,
    body: (_, height) => {
      const most = Math.min(MOST_HEIGHT, height);
      const lines = column(list, {
        gap: 16,
        height: most,
        scroll: { latest },
        element: { tag: "ul", label: name },
      });
      return [column([head?.(), lines, ...foot()], { gap: 12, maxHeight: most })];
    },
  });

export const chatLine = (line: string): UiNode =>
  text(line, TYPE.body, TONE.muted, { element: { tag: "p", attributes: { role: "status" } } });

export const historyFailure = (line: string, retry: () => void): UiBox =>
  notice({ tint: "bad", line, action: button(words.tryAgain, retry) });
