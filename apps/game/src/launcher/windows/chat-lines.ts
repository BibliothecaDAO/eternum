import { type AspectId, aspectName, formatClockTime } from "@bibliothecadao/types";
import type { ReadPlace } from "@/ui/features/social/realtime-chat/hooks/chat-map";
import { placeKey, type SharedPlace } from "@/ui/features/social/realtime-chat/model/place";
import { linkWords, mentions, messageParts } from "@/ui/features/social/realtime-chat/model/mentions";
import { appLook, button, chip, name as nameMark, portrait, TONE, TYPE, paragraph, rule } from "@/three/ui/ui-kit";
import type { Rank } from "@/three/ui/parts/ranked-face";
import type { UiTint } from "@/three/ui/ui-look";
import { column, row, stack, text, type UiBox, type UiChildren, type UiColor, type UiNode } from "@/three/ui/ui-node";
import { aspectMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

const FACE = 32;
const FACE_GAP = 12;
const LINE_AIR = 4;
const BAR = { width: 3, gap: 8, air: 2 } as const;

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
  canPoint: boolean;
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
  aspect === null ? otherwise : appLook().aspect[aspect];

export const chatLines = (view: LinesView): UiNode[] =>
  view.lines.flatMap((line) => [...(line.day ? [rule({ word: line.day })] : []), chatLine(line, view)]);

const chatLine = (line: ChatLine, view: LinesView): UiBox => {
  const { from, quote } = line;
  const press = () => view.open(line.id);
  const parts = line.isMuted || isPlaceAlone(line) ? [] : messageParts(line.content, view.names);
  const actions = view.actionsOf(line);
  const isOpened = view.opened === line.id;
  const { reply } = actions;
  const said = row(
    [
      from ? portrait(from.portraitUrl, false, FACE, { press, label: from.name }) : column([], { width: FACE }),
      column(
        [
          from && senderLine(from),
          quote && quoteLine(quote, () => view.showQuoted(quote.id)),
          ...saidIn(line, parts, view, press),
          isOpened && actionButtons(actions, view.readPlace),
        ],
        { gap: 4, grow: 1 },
      ),
    ],
    { gap: FACE_GAP, grow: 1 },
  );
  const wash = { fill: appLook().hover };
  return stack(
    [
      said,
      view.canPoint &&
        !isOpened &&
        reply && {
          ...button(words.chat.reply, reply, { size: "small" }),
          height: LINE_AIR * 2 + TYPE.strong.line,
          offset: [0, -LINE_AIR],
          whenPointed: true,
        },
    ],
    {
      key: line.id,
      justify: "end",
      pad: [LINE_AIR, LINE_AIR, LINE_AIR, LINE_AIR],
      pointedInside: true,
      paint: isOpened || view.litId === line.id ? wash : undefined,
      hover: wash,
      element: {
        tag: "li",
        press,
        attributes: { "data-message-id": line.id },
        showWhen: view.call?.id === line.id ? String(view.call.times) : undefined,
      },
    },
  );
};

const isPlaceAlone = ({ place, content }: ChatLine): boolean => place?.name === content.trim();

const senderLine = ({ name, aspect, sealed, time }: ChatPlayer & { time: string }): UiBox =>
  row([playerName({ name, aspect, sealed }), text(time, TYPE.label, TONE.muted)], { gap: 8, align: "center" });

export const playerName = ({ name, aspect, sealed }: Pick<ChatPlayer, "name" | "aspect" | "sealed">): UiBox =>
  nameMark({
    name,
    tint: aspectTint(aspect, "gold"),
    seal: sealed ? { iconUrl: iconUrl("final-seal"), label: words.shop.sealHolder } : undefined,
    crest:
      aspect === null
        ? undefined
        : { iconUrl: iconUrl(aspectMeaning(aspect)), name: aspectName(aspect), wordless: true },
  });

const quoteLine = ({ name, aspect, excerpt }: NonNullable<ChatLine["quote"]>, press: () => void): UiBox => ({
  ...besideBar(
    [
      nameMark({ name, size: "small", tint: aspectTint(aspect, "gold") }),
      text(excerpt, TYPE.label, TONE.muted, { lines: 1, shrink: true, grow: 1, writtenByPlayer: true }),
    ],
    TONE.lineStrong,
  ),
  key: "quote",
  hover: { fill: appLook().hover },
  element: { tag: "button", press },
});

export const besideBar = (told: UiChildren, bar: UiColor): UiBox =>
  row(
    [
      column([], { width: BAR.width, paint: { fill: bar } }),
      row(told, { gap: 6, align: "center", grow: 1, shrink: true, pad: [BAR.air, 0, BAR.air, 0] }),
    ],
    { gap: BAR.gap, align: "stretch" },
  );

const saidIn = (line: ChatLine, parts: MessageParts, view: LinesView, press: () => void): UiNode[] => {
  if (line.isMuted) return [text(words.chat.muted, TYPE.body, TONE.muted)];
  return [
    ...(parts.length > 0 ? [wordsOf(parts, view, press)] : []),
    ...parts.flatMap((part) => (part.type === "link" ? [linkButton(part.url, view.openLink)] : [])),
    ...(line.place ? [placeChip(line.place, view.readPlace)] : []),
  ];
};

const wordsOf = (parts: MessageParts, { me, aspectByName }: LinesView, press: () => void): UiBox =>
  paragraph({
    press,
    parts: parts.map((part) => {
      if (part.type === "text") return part.text;
      if (part.type === "link") return linkWords(part.url);
      const aspect = aspectByName?.get(part.name.toLowerCase()) ?? null;
      return { word: part.text, tint: mentions([part], me) ? "gold" : aspectTint(aspect, "muted") };
    }),
  });

const linkButton = (url: URL, open: (url: URL) => void): UiBox =>
  row([button(linkWords(url), () => open(url), { size: "small", iconUrl: iconUrl("external-link") })]);

export const placeChip = (place: SharedPlace, readPlace: ReadPlace): UiBox => {
  const { name, icon, open, gone, elsewhere } = readPlace(place);
  const why = elsewhere ? `${words.chat.inGame} ${place.game.name}` : gone ? words.chat.placeGone : undefined;
  return row(
    [
      chip(name, {
        iconUrl: iconUrl(icon),
        press: open ?? undefined,
        disabled: open === null,
        attributes: { "data-place-key": placeKey(place), ...(elsewhere && { "data-elsewhere": "" }) },
      }),
      why !== undefined && text(why, TYPE.label, TONE.muted),
    ],
    { gap: 6, align: "center", wrap: true },
  );
};

const actionButtons = ({ reply, message, mute, realm }: LineActions, readPlace: ReadPlace): UiBox =>
  row(
    [
      reply && button(words.chat.reply, reply, { size: "small" }),
      message && button(words.chat.message, message, { size: "small" }),
      mute && button(mute.muted ? words.chat.unmute : words.chat.mute, mute.toggle, { size: "small" }),
      realm && placeChip(realm, readPlace),
    ],
    { gap: 8, wrap: true, align: "center" },
  );

export const sentAt = (createdAt: string | Date): string => formatClockTime(new Date(createdAt).getTime() / 1000);
