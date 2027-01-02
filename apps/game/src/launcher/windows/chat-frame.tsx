import { iconUrl } from "@/ui/design-system/icon-meaning";
import { createContext, useContext, useEffect, useState } from "react";

import { useFramePart } from "@/hooks/use-frame-part";
import { useKeyboardHeightOn } from "@/hooks/use-keyboard-inset";
import { launcherLayers } from "@/three/game-ui/game-layers";
import type { UiPageSize } from "@/three/ui/parts/page";
import { heightWithin } from "@/three/ui/ui-layout";
import type { FrameSpace } from "@/three/game-ui/frame-places";
import type { useChatStrip } from "../match-chat/chat-strip";
import { useFrameSheet } from "@/ui/features/frontier/use-frame-sheet";
import { matchHeaderHeight } from "@/three/ui/ui-window";
import type { UiLook } from "@/three/ui/ui-look";
import { windowKit } from "@/three/game-ui/window-kit";
import { kitOf, COMPUTER_BAR } from "@/three/ui/ui-kit";
import { column, row, stack, text, type UiBox, type UiChildren, type UiNode } from "@/three/ui/ui-node";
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
  matchStrip?: ReturnType<typeof useChatStrip>;
  strip?: (width: number) => UiBox;
}

export const ChatStand = createContext<ChatStanding>({ place: "launcher", docked: false, called: 0 });

interface ChatContent {
  title: string;
  name?: string;
  close: () => void;
  tabs?: (phone: boolean, look: UiLook) => UiNode;
  talksTo?: UiNode;
  list: (phone: boolean) => UiChildren;
  isEmpty?: boolean;
  latest?: { nearOldest?: () => void; moved?: (atLatest: boolean) => void };
  foot: () => UiChildren;
}

export const ChatPlace = ({ content, asked = null }: { content: ChatContent; asked?: SmallWindow | null }) => {
  const { place, docked } = useContext(ChatStand);
  if (!docked && place === "match" && !asked) return <MatchChatSheet content={content} />;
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

const aboveStrip = (room: number) => room - DOCKED_CHAT.strip - GAP;
const openChatHeight = (room: number): number => Math.min(DOCKED_CHAT.height, aboveStrip(room));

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

export const useAtLowerRight = (draw: (width: number, height: number) => UiBox): void => {
  const keyboard = useKeyboardHeightOn(launcherLayers);
  usePlaceNotice((page) => {
    const { head } = IN_LAUNCHER;
    const { width, above } = besideHomesBar(page);
    const height = page.height - placeMeasures(false).foot - Math.max(above, keyboard);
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
};

const useMatchChatPanel = (content: ChatContent) => {
  const online = useRealtimeChatSelector((state) => Object.keys(state.onlinePlayers).length);
  return ({ look, width, height }: FrameSpace) => {
    const kit = kitOf(look);
    const phone = look.phone;
    const tabs = content.tabs?.(phone, look);
    const inside = width - 2 * look.skin.window.inside;
    const room =
      height - matchHeaderHeight(phone) - (tabs ? heightWithin(tabs, inside) + 12 : 4) - look.window.bodyPad[2];
    return kit.frame({
      title: content.title,
      iconUrl: iconUrl("chat"),
      closing: { label: words.close, close: content.close },
      status: online ? kit.chip(`${online} ${words.chat.online}`) : undefined,
      over: [tabs, chatBody(content, { width: inside, height: Math.max(0, room), phone })],
      width,
      maxHeight: height,
      fullHeight: true,
      attributes: { "data-chat-pane": "" },
      body: [],
    });
  };
};

const MatchChatSheet = ({ content }: { content: ChatContent }) => {
  const build = useMatchChatPanel(content);
  useFrameSheet({ label: content.title, size: "tall", close: content.close, build });
  return null;
};

const MatchDockedChat = ({ content }: { content: ChatContent }) => {
  const draw = useMatchChatPanel(content);
  const { matchStrip } = useContext(ChatStand);
  useFramePart("chat", {
    size: "tall",
    build: (space) =>
      column(
        [
          draw({ ...space, height: matchStrip ? aboveStrip(space.height) : space.height }),
          matchStrip?.(space.width, space.look),
        ],
        {
          gap: GAP,
          element: { tag: "div", layer: { modal: false, close: content.close, closesOutside: true } },
        },
      ),
  });
  useMarkFrameOpen(content.title, undefined, true);
  return null;
};

const standingChat = (content: ChatContent): SmallWindow => ({
  close: content.close,
  onPhoneBar: true,
  dialog: ({ width, height, phone }) =>
    chatPanel(content, {
      width: width - AT_THE_FOOT.width,
      height: Math.min(AT_THE_FOOT.most, height - AT_THE_FOOT.height),
      phone,
    }),
});

const chatPanel = (
  content: ChatContent,
  { width, height, phone }: UiPageSize,
  { inPlaceOfClose }: { inPlaceOfClose?: UiNode | false } = {},
): UiBox => {
  const { title, close, tabs } = content;
  const closing = inPlaceOfClose === undefined ? { label: words.close, close } : undefined;
  return windowKit().chatFrame({
    phone,
    label: title,
    head: [tabs && row([tabs(phone, windowKit().look)], { grow: 1 }), inPlaceOfClose],
    closing,
    width,
    height,
    attributes: { "data-chat-pane": "" },
    body: (inside) => [chatBody(content, { ...inside, phone })],
  });
};

const chatBody = (
  { title, name = title, talksTo, list, isEmpty = false, latest, foot }: ChatContent,
  { width, height, phone }: UiPageSize,
): UiBox => {
  const footMost = height - GAP - (talksTo ? heightWithin(talksTo, width) + GAP : 0);
  const lines = column(list(phone), {
    gap: GAP,
    height,
    pad: [0, isEmpty ? 0 : SCROLLBAR_ROOM, 0, 0],
    scroll: { latest },
    element: { tag: "ul", label: name },
  });
  const below = column(foot(), { gap: GAP, maxHeight: footMost });
  return column([talksTo, lines, below], { gap: GAP, maxHeight: height });
};

export const useChatTabs = (
  rooms: readonly ChatRoom[],
  shown: string | null,
): ((phone: boolean, look: UiLook) => UiBox) => {
  const actions = useRealtimeChatActions();
  const worldZones = useRealtimeChatSelector((state) => state.worldZones);
  const unread = useRealtimeChatSelector(directUnread);
  const tab = (key: string, label: string, count: number) => ({
    key,
    label,
    badge: count > 0 ? { word: String(count), label: words.unreadChatMessages(count) } : undefined,
  });
  return (phone, look) =>
    kitOf(look).tabs({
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
  return (
    online > 0 &&
    text(`${online} ${words.chat.online}`, windowKit().look.type.label, windowKit().look.tone.muted, { lines: 1 })
  );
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
      row(
        [
          windowKit().button(words.chat.newMessages, () => show(newestId), {
            size: "small",
            iconUrl: iconUrl("arrow-down"),
          }),
        ],
        {
          justify: "center",
        },
      ),
  };
};

export const chatLine = (line: string): UiNode =>
  text(line, windowKit().look.type.body, windowKit().look.tone.muted, {
    element: { tag: "p", attributes: { role: "status" } },
  });

export const historyFailure = (line: string, retry: () => void): UiBox =>
  windowKit().notice({ tint: "bad", line, action: windowKit().button(words.tryAgain, retry) });
