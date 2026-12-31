import { type AspectId, aspectName, formatClockTime } from "@bibliothecadao/types";
import type { ReadPlace } from "@/ui/features/social/realtime-chat/hooks/chat-map";
import { placeKey, type SharedPlace } from "@/ui/features/social/realtime-chat/model/place";
import { linkWords, mentions, messageParts } from "@/ui/features/social/realtime-chat/model/mentions";
import { windowKit } from "@/three/game-ui/window-kit";
import type { Rank } from "@/three/ui/parts/ranked-face";
import type { UiTint } from "@/three/ui/ui-look";
import { column, row, text, type UiBox, type UiNode } from "@/three/ui/ui-node";
import { courtIcon } from "@/ui/features/frontier/frame/court-icons";
import { aspectMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const FACE = 24;

export interface ChatPlayer {
  id: string;
  name: string;
  portraitUrl: string | null;
  aspect: AspectId | null;
  sealed: boolean;
  gloryRank: Rank | undefined;
}

export interface ChatLine {
  id: string;
  senderId: string;
  day?: string;
  from?: ChatPlayer & { time: string };
  quote?: Pick<ChatPlayer, "name" | "aspect"> & { id: string; excerpt: string };
  content: string;
  place: SharedPlace | null;
  isMuted: boolean;
}

export interface LineActions {
  reply?: () => void;
  message?: () => void;
  mute?: { muted: boolean; toggle: () => void };
  realm?: SharedPlace | null;
}

export interface MessageCall {
  id: string;
  times: number;
}

interface LinesView {
  lines: readonly ChatLine[];
  names: readonly string[];
  me: string | null;
  aspectByName?: ReadonlyMap<string, AspectId>;
  opened: string | null;
  open: (id: string) => void;
  actionsOf: (line: ChatLine) => LineActions;
  openLink: (url: URL) => void;
  readPlace: ReadPlace;
  call: MessageCall | null;
  litId: string | null;
  showQuoted: (id: string) => void;
}

type MessageParts = ReturnType<typeof messageParts>;

export const aspectTint = (aspect: AspectId | null, otherwise: UiTint): UiTint =>
  aspect === null ? otherwise : windowKit().look.aspect[aspect];

export const chatLines = (view: LinesView): UiNode[] =>
  view.lines.flatMap((line) => [...(line.day ? [windowKit().rule({ word: line.day })] : []), chatLine(line, view)]);

const chatLine = (line: ChatLine, view: LinesView): UiBox => {
  const { from, quote: quoted } = line;
  const press = () => view.open(line.id);
  const parts = line.isMuted || isPlaceAlone(line) ? [] : messageParts(line.content, view.names);
  const actions = view.actionsOf(line);
  const isOpened = view.opened === line.id;
  const { reply } = actions;
  const said = column(
    [
      from && senderLine(from, press),
      quoted && quoteLine(quoted, () => view.showQuoted(quoted.id)),
      ...saidIn(line, parts, view, press),
      isOpened && actionButtons(actions, view.readPlace),
    ],
    { gap: 4, grow: 1 },
  );
  return windowKit().speech({
    key: line.id,
    said,
    answer: !isOpened && reply ? windowKit().button(words.chat.reply, reply, { size: "small" }) : undefined,
    lit: isOpened || view.litId === line.id,
    press,
    showWhen: view.call?.id === line.id ? String(view.call.times) : undefined,
    attributes: { "data-message-id": line.id },
  });
};

const isPlaceAlone = ({ place, content }: ChatLine): boolean => place?.name === content.trim();

const senderLine = (from: ChatPlayer & { time: string }, press: () => void): UiBox =>
  row(
    [
      windowKit().portrait(from.portraitUrl, false, FACE, { press, label: from.name }),
      playerName(from),
      text(from.time, windowKit().look.type.label, windowKit().look.tone.muted),
    ],
    { gap: 6, align: "center" },
  );

export const playerName = ({ name, aspect, sealed }: Pick<ChatPlayer, "name" | "aspect" | "sealed">): UiBox =>
  windowKit().name({
    name,
    tint: aspectTint(aspect, "gold"),
    seal: sealed ? { iconUrl: courtIcon("final-seal"), label: words.shop.sealHolder } : undefined,
    crest:
      aspect === null
        ? undefined
        : { iconUrl: courtIcon(aspectMeaning(aspect)), name: aspectName(aspect), wordless: true },
  });

const quoteLine = ({ name, aspect, excerpt }: NonNullable<ChatLine["quote"]>, press: () => void): UiBox =>
  windowKit().quote({
    press,
    told: [
      windowKit().name({ name, size: "small", tint: aspectTint(aspect, "gold") }),
      text(excerpt, windowKit().look.type.label, windowKit().look.tone.muted, {
        lines: 1,
        shrink: true,
        grow: 1,
        writtenByPlayer: true,
      }),
    ],
  });

const saidIn = (line: ChatLine, parts: MessageParts, view: LinesView, press: () => void): UiNode[] => {
  if (line.isMuted) return [text(words.chat.muted, windowKit().look.type.body, windowKit().look.tone.muted)];
  return [
    ...(parts.length > 0 ? [wordsOf(parts, view, press)] : []),
    ...parts.flatMap((part) => (part.type === "link" ? [linkButton(part.url, view.openLink)] : [])),
    ...(line.place ? [placeChip(line.place, view.readPlace)] : []),
  ];
};

const wordsOf = (parts: MessageParts, { me, aspectByName }: LinesView, press: () => void): UiBox =>
  windowKit().paragraph({
    press,
    parts: parts.map((part) => {
      if (part.type === "text") return part.text;
      if (part.type === "link") return linkWords(part.url);
      const aspect = aspectByName?.get(part.name.toLowerCase()) ?? null;
      return { word: part.text, tint: mentions([part], me) ? "gold" : aspectTint(aspect, "muted") };
    }),
  });

const linkButton = (url: URL, open: (url: URL) => void): UiBox =>
  row([windowKit().button(linkWords(url), () => open(url), { size: "small", iconUrl: courtIcon("external-link") })]);

export const placeChip = (place: SharedPlace, readPlace: ReadPlace): UiBox => {
  const { name, icon, open, gone, elsewhere } = readPlace(place);
  const why = elsewhere ? `${words.chat.inGame} ${place.game.name}` : gone ? words.chat.placeGone : undefined;
  return row(
    [
      windowKit().chip(name, {
        iconUrl: courtIcon(icon),
        press: open ?? undefined,
        disabled: open === null,
        attributes: { "data-place-key": placeKey(place), ...(elsewhere && { "data-elsewhere": "" }) },
      }),
      why !== undefined && text(why, windowKit().look.type.label, windowKit().look.tone.muted),
    ],
    { gap: 6, align: "center", wrap: true },
  );
};

const actionButtons = ({ reply, message, mute, realm }: LineActions, readPlace: ReadPlace): UiBox =>
  row(
    [
      reply && windowKit().button(words.chat.reply, reply, { size: "small" }),
      message && windowKit().button(words.chat.message, message, { size: "small" }),
      mute && windowKit().button(mute.muted ? words.chat.unmute : words.chat.mute, mute.toggle, { size: "small" }),
      realm && placeChip(realm, readPlace),
    ],
    { gap: 8, wrap: true, align: "center" },
  );

export const sentAt = (createdAt: string | Date): string => formatClockTime(new Date(createdAt).getTime() / 1000);
