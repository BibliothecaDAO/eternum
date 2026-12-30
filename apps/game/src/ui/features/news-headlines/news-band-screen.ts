import { HUD_NOTICE_MARK } from "@/three/utils/labels/hud-clearance";
import type { PlayerNames } from "@/hooks/use-player-profile";
import { alertsStillOn } from "@/pwa/alerts-attention";
import type { HudLook } from "@/three/ui/hud-look";
import { kitOf } from "@/three/ui/ui-kit";
import { heightWithin } from "@/three/ui/ui-layout";
import type { UiTint } from "@/three/ui/ui-look";
import { column, row, type UiBox } from "@/three/ui/ui-node";
import type { UiParagraphPart } from "@/three/ui/parts/paragraph";
import { HUD_LAYOUT } from "@/tokens";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { AspectId } from "@bibliothecadao/types";

import type { HeadlinePart } from "./headline-types";

export interface News {
  id: string;
  icon: IconMeaning;
  tone?: "good" | "bad" | "warn";
  aspect?: AspectId;
  eyebrow: string;
  title: string;
  line: readonly HeadlinePart[];
  lastsMs: number;
}

export interface LostConnection {
  state: "reconnecting" | "lost" | "outdated";
  act: () => void;
}

interface NewsBand {
  connection: LostConnection | null;
  retryAlerts: (() => void) | null;
  news: readonly News[];
  nameOf: PlayerNames["reading"];
  aspectOf: (player: bigint) => AspectId | null;
}

const TOP = { desktop: parseFloat(HUD_LAYOUT.header), frontier: 100, blitz: 140 };
const GAP = 8;
const SIDE = 16;
const WIDEST = 640;
const NOTICE_WIDEST = 480;

const CONNECTION_LINES: Record<LostConnection["state"], string> = {
  get reconnecting() {
    return words.offlineBanner.reconnecting;
  },
  get lost() {
    return words.offlineBanner.connectionLost;
  },
  get outdated() {
    return words.offlineBanner.newVersion;
  },
};

const topOf = ({ phone, mode }: HudLook): number =>
  phone ? (mode === "frontier" ? TOP.frontier : TOP.blitz) : TOP.desktop;

export const newsBandScreen = (
  band: NewsBand,
  look: HudLook,
  width: number,
): { node: UiBox; top: number; foot: number } => {
  const across = Math.min(WIDEST, width - SIDE * 2);
  const notice = { width: Math.min(NOTICE_WIDEST, across) };
  const news = band.news.map((each) => ({ ...newsCard(each, band, look), key: each.id, width: across }));
  const cards = [
    band.connection && { ...connectionNotice(band.connection, look), ...notice },
    band.retryAlerts && { ...alertsStillOn(band.retryAlerts, look), ...notice },
    news.length > 0 && column(news, { gap: GAP, untouched: true }),
  ];
  const top = topOf(look);
  const marked = cards.map(
    (card) =>
      card && {
        ...card,
        element: {
          tag: "div" as const,
          ...card.element,
          attributes: { ...card.element?.attributes, ...HUD_NOTICE_MARK },
        },
      },
  );
  const node = column(marked, { width, gap: GAP, align: "center", pad: [top, SIDE, 0, SIDE] });
  return { node, top, foot: cards.some(Boolean) ? heightWithin(node, width) + GAP : 0 };
};

const connectionNotice = ({ state, act }: LostConnection, look: HudLook): UiBox => {
  const { notice, button } = kitOf(look);
  const verb = state === "outdated" ? words.settings.reload : words.offlineBanner.retry;
  return notice({
    tint: state === "reconnecting" ? "warn" : "bad",
    iconUrl: iconUrl("network-off"),
    line: CONNECTION_LINES[state],
    action: state === "reconnecting" ? undefined : button(verb, act, { size: "small", iconUrl: iconUrl("refresh") }),
    urgent: true,
  });
};

const newsCard = (news: News, band: NewsBand, look: HudLook): UiBox => {
  const { icon, eyebrow, title, line, lastsMs } = news;
  return kitOf(look).notice({
    face: "boxed",
    tint: tintOf(news, look),
    iconUrl: iconUrl(icon),
    eyebrow,
    title,
    line:
      line.length > 0 ? kitOf(look).paragraph({ parts: line.map((part) => saidPart(part, band, look)) }) : undefined,
    lastsMs,
  });
};

const tintOf = ({ tone, aspect }: News, look: HudLook): UiTint =>
  tone ?? (aspect === undefined ? "gold" : look.aspect[aspect]);

const saidPart = (part: HeadlinePart, { nameOf, aspectOf }: NewsBand, look: HudLook): UiParagraphPart => {
  if (typeof part === "string") return part;
  const { state, text } = nameOf(part.player);
  if (state === "named") {
    const aspect = aspectOf(part.player);
    return { bold: text, tint: aspect === null ? "ink" : look.aspect[aspect] };
  }
  const stateLabel = state === "waiting" ? words.nameWaiting : words.nameUnavailable;
  return { drawn: row([kitOf(look).name({ name: text, state, stateLabel })], { pad: [0, 4, 0, 0] }) };
};
