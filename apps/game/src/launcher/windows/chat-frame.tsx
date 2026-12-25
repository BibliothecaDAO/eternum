import { createContext, useContext, useEffect, useState } from "react";

import { useFramePart } from "@/hooks/use-frame-part";
import type { UiPageSize } from "@/three/ui/parts/page";
import { heightWithin } from "@/three/ui/ui-layout";
import { button, tabs, TONE, TYPE, notice } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { useSheetCloses } from "@/ui/design-system/kit/sheet-closes";
import { words } from "@/ui/design-system/kit/words";
import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { MESSAGES_TAB } from "@/ui/features/social/realtime-chat/hooks/use-shown-place";
import type { ChatRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";
import { directUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { placeMeasures } from "../place-frame";
import { usePlaceNotice } from "../use-place-view";
import type { MessageCall } from "./chat-lines";
import { type SmallWindow, windowWithin } from "./small-window";
import { useSmallWindow } from "./window-slot";

const ON_COMPUTER = { width: 520, height: 760, margin: 80 } as const;
const ON_PHONE = { width: 16, height: 24 } as const;
const LIT_MS = 1_500;
const GAP = 8;
const SCROLLBAR_ROOM = 14;

const IN_LAUNCHER = { width: 340, height: 440, right: 16 } as const;
const BAR_ROOM = { width: 696, height: 118, air: 12 } as const;

export const ChatStand = createContext<{ place: "launcher" | "match"; docked: boolean; called: number }>({
  place: "launcher",
  docked: false,
  called: 0,
});

interface ChatContent {
  title: string;
  name?: string;
  close: () => void;
  cue?: UiChildren;
  head?: (phone: boolean) => UiNode;
  list: (phone: boolean) => UiChildren;
  isEmpty?: boolean;
  latest?: { nearOldest?: () => void; moved?: (atLatest: boolean) => void };
  foot: () => UiChildren;
}

export const ChatPlace = ({ content, asked = null }: { content: ChatContent; asked?: SmallWindow | null }) => {
  const { place, docked } = useContext(ChatStand);
  if (!docked) return <StandingWindow window={asked ?? standingChat(content)} />;
  return (
    <>
      {place === "match" ? <MatchDockedChat content={content} /> : <LauncherDockedChat content={content} />}
      {asked && <StandingWindow window={asked} />}
    </>
  );
};

const StandingWindow = ({ window }: { window: SmallWindow }) => {
  useSmallWindow(window);
  return null;
};

const LauncherDockedChat = ({ content }: { content: ChatContent }) => {
  useAtLowerRight(() => {
    const { width, height } = IN_LAUNCHER;
    return { ...chatPanel(content, { width, height, phone: false }), height };
  });
  return null;
};

export const useAtLowerRight = (draw: (width: number) => UiBox): void =>
  usePlaceNotice((page) => {
    const { width, right } = IN_LAUNCHER;
    const { foot, height: barHeight } = { foot: placeMeasures(false).foot, height: BAR_ROOM.height };
    const besideBar = (page.width - BAR_ROOM.width) / 2 - BAR_ROOM.air >= width + right;
    const clear = besideBar ? foot : foot + barHeight + BAR_ROOM.air;
    return stack(
      [
        column([draw(width)], {
          height: page.height - clear,
          width,
          justify: "end",
          offset: [page.width - right - width, 0],
        }),
      ],
      page,
    );
  });

const MatchDockedChat = ({ content }: { content: ChatContent }) => {
  useFramePart("chat", {
    build: ({ width, height }) => chatPanel(content, { width, height, phone: false }),
  });
  useMarkFrameOpen(content.title, undefined, true);
  useSheetCloses(content.close);
  return null;
};

const standingChat = (content: ChatContent): SmallWindow => ({
  close: content.close,
  dialog: (page) => chatPanel(content, standingSize(page)),
});

const standingSize = ({ width, height, phone }: UiPageSize): UiPageSize =>
  phone
    ? { width: width - ON_PHONE.width, height: height - ON_PHONE.height, phone }
    : { width: ON_COMPUTER.width, height: Math.min(ON_COMPUTER.height, height - ON_COMPUTER.margin), phone };

const chatPanel = (content: ChatContent, { width, height, phone }: UiPageSize): UiBox => {
  const { title, close, cue } = content;
  const panelAround = (body: (inside: number) => UiChildren): UiBox =>
    windowWithin({ title, close, cue, attributes: { "data-chat-pane": "" }, body }, { width, maxHeight: height });
  const frameHeight = heightWithin(
    panelAround(() => [column([])]),
    width,
  );
  return panelAround((inside) => [chatBody(content, { width: inside, height: height - frameHeight, phone })]);
};

const chatBody = (
  { title, name = title, head, list, isEmpty = false, latest, foot }: ChatContent,
  { width, height, phone }: UiPageSize,
): UiBox => {
  const tabsRow = head?.(phone);
  const footMost = height - GAP - (tabsRow ? heightWithin(tabsRow, width) + GAP : 0);
  const lines = column(list(phone), {
    gap: GAP,
    height,
    pad: [0, isEmpty ? 0 : SCROLLBAR_ROOM, 0, 0],
    scroll: { latest },
    element: { tag: "ul", label: name },
  });
  const below = column(foot(), { gap: GAP, maxHeight: footMost });
  return column([tabsRow, lines, below], { gap: GAP, maxHeight: height });
};

export const useChatTabs = (rooms: readonly ChatRoom[], shown: string | null): ((phone: boolean) => UiBox) => {
  const actions = useRealtimeChatActions();
  const zones = useRealtimeChatSelector((state) => state.worldZones);
  const unread = useRealtimeChatSelector(directUnread);
  const tab = (key: string, label: string, count: number) => ({
    key,
    label,
    badge: count > 0 ? { word: String(count), label: `${count} ${words.chat.unread}` } : undefined,
  });
  return (phone) =>
    tabs({
      label: words.chat.chat,
      phone,
      choices: [
        ...rooms.map((room) => tab(room.zoneId, room.label, zones[room.zoneId]?.unreadCount ?? 0)),
        tab(MESSAGES_TAB, words.chat.messages, unread),
      ],
      chosen: shown,
      choose: (key) => (key === MESSAGES_TAB ? actions.showMessages() : actions.showRoom(key)),
    });
};

export const useOnlineCue = (): UiChildren => {
  const online = useRealtimeChatSelector((state) => Object.keys(state.onlinePlayers).length);
  return online > 0 ? [text(`${online} ${words.chat.online}`, TYPE.label, TONE.muted, { lines: 1 })] : [];
};

export const useMessageCalls = (newestId: string | undefined) => {
  const [call, setCall] = useState<MessageCall | null>(null);
  const [leftAt, setLeftAt] = useState<string | null>(null);
  const [litId, setLitId] = useState<string | null>(null);
  useEffect(() => {
    if (litId === null) return;
    const timer = setTimeout(() => setLitId(null), LIT_MS);
    return () => clearTimeout(timer);
  }, [litId, call]);
  const show = (id: string) => setCall((last) => ({ id, times: (last?.times ?? 0) + 1 }));
  const hasNewer = leftAt !== null && newestId !== undefined && leftAt !== newestId;
  return {
    call,
    litId,
    showQuoted: (id: string) => {
      show(id);
      setLitId(id);
    },
    moved: (atLatest: boolean) => setLeftAt(atLatest ? null : (newestId ?? "")),
    jump:
      hasNewer &&
      row([button(words.chat.newMessages, () => show(newestId), { size: "small", iconUrl: iconUrl("arrow-down") })], {
        justify: "center",
      }),
  };
};

export const chatLine = (line: string): UiNode =>
  text(line, TYPE.body, TONE.muted, { element: { tag: "p", attributes: { role: "status" } } });

export const historyFailure = (line: string, retry: () => void): UiBox =>
  notice({ tint: "bad", line, action: button(words.tryAgain, retry) });
