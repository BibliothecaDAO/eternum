import { formatClockTime } from "@bibliothecadao/types";
import type { SharedPlace } from "@/ui/features/social/realtime-chat/model/place";
import { messageParts } from "@/ui/features/social/realtime-chat/model/mentions";
import { button, chip, portrait, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { paragraph } from "./window-kit";
import { wordRule } from "./word-rule";

const FACE = 40;
const FACE_GAP = 12;

export interface ChatPlayer {
  id: string;
  name: string;
  portraitUrl: string | null;
}

export interface ChatLine {
  id: string;
  senderId: string;
  day?: string;
  from?: ChatPlayer & { time: string };
  quote?: { name: string; excerpt: string };
  content: string;
  place: SharedPlace | null;
  isMuted: boolean;
}

export interface LineActions {
  reply?: () => void;
  message?: () => void;
  mute?: { muted: boolean; toggle: () => void };
}

interface LinesView {
  lines: readonly ChatLine[];
  names: readonly string[];
  me: string | null;
  opened: string | null;
  open: (id: string) => void;
  actionsOf: (line: ChatLine) => LineActions;
  openLink: (url: URL) => void;
}

export const chatLines = (view: LinesView): UiNode[] =>
  view.lines.flatMap((line) => [...(line.day ? [wordRule(line.day)] : []), chatLine(line, view)]);

const chatLine = (line: ChatLine, view: LinesView): UiBox => {
  const { from } = line;
  const press = () => view.open(line.id);
  return row(
    [
      from ? portrait(from.portraitUrl, false, FACE) : column([], { width: FACE }),
      column(
        [
          from && senderLine(from, press),
          line.quote && quoteLine(line.quote),
          ...saidIn(line, view, press),
          view.opened === line.id && actionButtons(view.actionsOf(line)),
        ],
        { gap: 4, grow: 1 },
      ),
    ],
    { key: line.id, gap: FACE_GAP, element: { tag: "li", attributes: { "data-message-id": line.id } } },
  );
};

const senderLine = ({ name, time }: { name: string; time: string }, press: () => void): UiBox =>
  row(
    [
      text(name, TYPE.strong, TONE.gold, { lines: 1, shrink: true, writtenByPlayer: true }),
      text(time, TYPE.label, TONE.muted),
    ],
    { gap: 8, align: "center", element: { tag: "button", press } },
  );

const quoteLine = ({ name, excerpt }: { name: string; excerpt: string }): UiBox =>
  row(
    [
      text(name, TYPE.labelStrong, TONE.gold, { lines: 1, writtenByPlayer: true }),
      text(excerpt, TYPE.label, TONE.muted, { lines: 1, shrink: true, writtenByPlayer: true }),
    ],
    { gap: 6 },
  );

const saidIn = (line: ChatLine, view: LinesView, press: () => void): UiNode[] => {
  if (line.isMuted) return [text(words.chat.muted, TYPE.body, TONE.muted)];
  const parts = line.place?.name === line.content.trim() ? [] : messageParts(line.content, view.names);
  return [
    ...(parts.length > 0 ? [wordsOf(parts, view.me, press)] : []),
    ...parts.flatMap((part) => (part.type === "link" ? [linkButton(part.url, view.openLink)] : [])),
    ...(line.place ? [chip(line.place.name, { iconUrl: iconUrl(line.place.icon) })] : []),
  ];
};

const wordsOf = (parts: ReturnType<typeof messageParts>, me: string | null, press: () => void): UiBox => ({
  ...paragraph({
    parts: parts.map((part) => {
      if (part.type === "text") return part.text;
      if (part.type === "mention") return { word: part.text, tint: part.name === me ? "gold" : "accent" };
      return { word: linkWords(part.url), tint: "accent" };
    }),
  }),
  element: { tag: "button", press },
});

const linkButton = (url: URL, open: (url: URL) => void): UiBox =>
  row([button(linkWords(url), () => open(url), { size: "small", iconUrl: iconUrl("external-link") })]);

const linkWords = (url: URL): string =>
  `${url.host.replace(/^www\./, "")}${url.pathname === "/" ? "" : url.pathname}${url.search}`;

const actionButtons = ({ reply, message, mute }: LineActions): UiBox =>
  row(
    [
      reply && button(words.chat.reply, reply, { size: "small" }),
      message && button(words.chat.message, message, { size: "small" }),
      mute && button(mute.muted ? words.chat.unmute : words.chat.mute, mute.toggle, { size: "small" }),
    ],
    { gap: 8, wrap: true },
  );

export const sentAt = (createdAt: string | Date): string => formatClockTime(new Date(createdAt).getTime() / 1000);
