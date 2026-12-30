import { createContext, useContext, useEffect, useState } from "react";

import { useFramePart } from "@/hooks/use-frame-part";
import type { UiPageSize } from "@/three/ui/parts/page";
import { heightWithin } from "@/three/ui/ui-layout";
import { placePicture, button, chatFrame, COMPUTER_BAR, tabs, TONE, TYPE, notice } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { words } from "@/ui/design-system/kit/words";
import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
} from "@/ui/features/social/realtime-chat/hooks/use-realtime-chat";
import { MESSAGES_TAB } from "@/ui/features/social/realtime-chat/hooks/use-shown-place";
import type { ChatRoom } from "@/ui/features/social/realtime-chat/model/chat-rooms";
import { directUnread, roomUnread } from "@/ui/features/social/realtime-chat/model/direct-unread";

import { placeMeasures } from "../place-frame";
import { usePlaceNotice } from "../use-place-view";
import type { MessageCall } from "./chat-lines";
import { DOCKED_CHAT } from "./chat-size";
import type { SmallWindow } from "./small-window";
import { useSmallWindow } from "./window-slot";

const AT_THE_FOOT = { width: 16, height: 12, most: 496 } as const;
const LIT_MS = 1_500;
const GAP = 8;
const SCROLLBAR_ROOM = 14;

const IN_LAUNCHER = { right: 16, head: 110 } as const;
const BAR_AIR = 12;

interface ChatStanding {
  place: "launcher" | "match";
  docked: boolean;
  called: number;
  channels?: (phone: boolean) => UiNode;
  strip?: (width: number) => UiBox;
}

export const ChatStand = createContext<ChatStanding>({ place: "launcher", docked: false, called: 0 });

export const useChatSign = (): string =>
  useContext(ChatStand).place === "match" ? iconUrl("chat") : placePicture("chat");

interface ChatPanel {
  channels?: ChatStanding["channels"];
  title: string;
  close: () => void;
  tabs?: (phone: boolean) => UiNode;
  talksTo?: UiNode;
}

interface Conversation extends ChatPanel {
  feed?: never;
  name?: string;
  list: (phone: boolean) => UiChildren;
  isEmpty?: boolean;
  latest?: { nearOldest?: () => void; moved?: (atLatest: boolean) => void };
  foot: () => UiChildren;
}

type ChatContent = Conversation | (ChatPanel & { feed: (size: UiPageSize) => UiNode });

export const ChatPlace = ({ content: given, asked = null }: { content: ChatContent; asked?: SmallWindow | null }) => {
  const { place, docked, channels } = useContext(ChatStand);
  const content = { ...given, channels };
  if (!docked) return <StandingWindow window={asked ?? standingChat(content, place)} />;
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

const openChatHeight = (room: number): number => Math.min(DOCKED_CHAT.height, room - DOCKED_CHAT.strip - GAP);

const useDockedChat = (content: ChatContent): ((width: number, room: number) => UiBox) => {
  const { strip } = useContext(ChatStand);
  const online = useOnlineCount();
  return (width, room) => {
    const under = strip!(width);
    const size = { width, height: openChatHeight(room), phone: false };
    const isNarrow = width < DOCKED_CHAT.launcher.most;
    const panel = isNarrow
      ? chatPanel(underItsCount(content, online), size, { inPlaceOfClose: false })
      : chatPanel(content, size, { inPlaceOfClose: online });
    return column([panel, under], {
      gap: GAP,
      element: { tag: "div", layer: { modal: false, close: content.close, closesOutside: true } },
    });
  };
};

const underItsCount = (content: ChatContent, online: UiNode | false): ChatContent => ({
  ...content,
  talksTo: online ? column([row([online], { justify: "end" }), content.talksTo], { gap: GAP }) : content.talksTo,
});

const LauncherDockedChat = ({ content }: { content: ChatContent }) => {
  useAtLowerRight(useDockedChat(content));
  return null;
};

const besideHomesBar = (page: UiPageSize): { width: number; above: number } => {
  const { least, most } = DOCKED_CHAT.launcher;
  const room = (page.width - COMPUTER_BAR.width) / 2 - BAR_AIR - IN_LAUNCHER.right;
  if (room < least) return { width: most, above: COMPUTER_BAR.height + BAR_AIR };
  return { width: Math.min(most, room), above: 0 };
};

export const launcherChatLeft = (page: UiPageSize): number =>
  page.width - IN_LAUNCHER.right - besideHomesBar(page).width;

export const launcherChatTop = (page: UiPageSize, isOpen: boolean): number => {
  const foot = page.height - placeMeasures(false).foot - besideHomesBar(page).above;
  const strip = foot - DOCKED_CHAT.strip;
  return isOpen ? strip - GAP - openChatHeight(foot - IN_LAUNCHER.head) : strip;
};

export const useAtLowerRight = (draw: (width: number, height: number) => UiBox): void =>
  usePlaceNotice((page) => {
    const { head } = IN_LAUNCHER;
    const { width, above } = besideHomesBar(page);
    const height = page.height - placeMeasures(false).foot - above;
    return stack(
      [
        column([draw(width, height - head)], {
          height,
          width,
          justify: "end",
          offset: [launcherChatLeft(page), 0],
        }),
      ],
      page,
    );
  });

const MatchDockedChat = ({ content }: { content: ChatContent }) => {
  const draw = useDockedChat(content);
  useFramePart("chat", { build: ({ width, height }) => draw(width, height) });
  useMarkFrameOpen(content.title, undefined, true);
  return null;
};

const standingChat = (content: ChatContent, place: ChatStanding["place"]): SmallWindow => ({
  close: content.close,
  onPhoneBar: place === "launcher" || Boolean(content.channels),
  dialog: ({ width, height, phone }) =>
    chatPanel(content, {
      width: width - AT_THE_FOOT.width,
      height: Math.min(
        place === "launcher" || content.channels ? AT_THE_FOOT.most : Infinity,
        height - AT_THE_FOOT.height,
      ),
      phone,
    }),
});

const chatPanel = (
  content: ChatContent,
  { width, height, phone }: UiPageSize,
  { inPlaceOfClose }: { inPlaceOfClose?: UiNode | false } = {},
): UiBox => {
  const { title, close, channels, feed } = content;
  const tabs = channels ?? content.tabs;
  const closing = inPlaceOfClose === undefined ? { label: words.close, close } : undefined;
  return chatFrame({
    phone,
    label: title,
    head: [tabs && row([tabs(phone)], { grow: 1 }), inPlaceOfClose],
    closing,
    width,
    height,
    attributes: feed ? { "data-feed-pane": "" } : { "data-chat-pane": "" },
    body: (inside) => [feed ? feed({ ...inside, phone }) : chatBody(content, { ...inside, phone })],
  });
};

const chatBody = (
  { title, name = title, talksTo, list, isEmpty = false, latest, foot, channels, tabs }: Conversation,
  { width, height, phone }: UiPageSize,
): UiBox => {
  const rooms = channels && tabs?.(phone);
  if (rooms) height -= heightWithin(rooms, width) + GAP;
  const footMost = height - GAP - (talksTo ? heightWithin(talksTo, width) + GAP : 0);
  const lines = column(list(phone), {
    gap: GAP,
    height,
    pad: [0, isEmpty ? 0 : SCROLLBAR_ROOM, 0, 0],
    scroll: { latest },
    element: { tag: "ul", label: name },
  });
  const below = column(foot(), { gap: GAP, maxHeight: footMost });
  return column([rooms, column([talksTo, lines, below], { gap: GAP, maxHeight: height })], { gap: GAP });
};

export const useChatTabs = (rooms: readonly ChatRoom[], shown: string | null): ((phone: boolean) => UiBox) => {
  const actions = useRealtimeChatActions();
  const worldZones = useRealtimeChatSelector((state) => state.worldZones);
  const unread = useRealtimeChatSelector(directUnread);
  const tab = (key: string, label: string, count: number) => ({
    key,
    label,
    badge: count > 0 ? { word: String(count), label: words.unreadChatMessages(count) } : undefined,
  });
  return (phone) =>
    tabs({
      label: words.chat.chat,
      phone,
      choices: [
        ...rooms.map((room) => tab(room.zoneId, room.label, roomUnread({ worldZones }, room.zoneId))),
        tab(MESSAGES_TAB, words.chat.messages, unread),
      ],
      chosen: shown,
      choose: (key) => (key === MESSAGES_TAB ? actions.showMessages() : actions.showRoom(key)),
    });
};

const useOnlineCount = (): UiNode | false => {
  const online = useRealtimeChatSelector((state) => Object.keys(state.onlinePlayers).length);
  return online > 0 && text(`${online} ${words.chat.online}`, TYPE.label, TONE.muted, { lines: 1 });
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
