import { MEDAL_COLORS } from "@/tokens";

import { tintOf, type UiLook, type UiTint } from "../ui-look";
import {
  blend,
  colorOf,
  column,
  fainter,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiColor,
  type UiElement,
  type UiNode,
  type UiPaint,
  type UiTextStyle,
  withAlpha,
} from "../ui-node";
import { tileOutline } from "../ui-tile-pen";
import { badgeOf, type BadgeOptions } from "./badge";
import { cssOf } from "./drawn";
import { drawnUrl } from "../../utils/drawn-url";
import { hexagon } from "./hexagon";
import { overSceneOf } from "./over-scene";

const SIZES = {
  20: { icon: 14, badgeOut: [4, 2] },
  24: { icon: 16, badgeOut: [4, 2] },
  32: { icon: 22, badgeOut: [6, 3] },
  36: { icon: 20, badgeOut: [6, 3] },
  40: { icon: 22, badgeOut: [6, 3] },
  46: { icon: 30, badgeOut: [5, 3] },
  62: { icon: 38, badgeOut: [5, 3] },
} as const satisfies Record<number, { icon: number; badgeOut: readonly [right: number, bottom: number] }>;

export type MedalPlace = 1 | 2 | 3;
type MarkState = "lit" | "faint" | "locked" | "open" | "waiting";
type MarkFace = { iconUrl: string; sign?: undefined } | { sign: string; iconUrl?: undefined };
type MarkShape =
  | { shape?: "round"; ring?: { share: number; tint: UiTint } }
  | { shape: "gem" | "shield" | "hexagon" | "tile"; ring?: undefined };

export type MarkOptions = {
  label: string;
  tip?: UiElement["tip"];
  size: keyof typeof SIZES;
  tint?: UiTint;
  rim?: UiTint;
  medal?: MedalPlace;
  state?: MarkState;
  ground?: "button" | "add";
  badge?: BadgeOptions;
  crownUrl?: string;
  press?: () => void;
  opensTip?: boolean;
  expanded?: boolean;
  named?: { word: string; width: number };
} & MarkFace &
  MarkShape;

const FAINT = 0.6;
const WHITE: UiColor = [1, 1, 1, 1];
const BLACK: UiColor = [0, 0, 0, 1];
const GEM = "6.5,0 19.5,0 26,11 19.5,22 6.5,22 0,11";
const GEM_WIDTH = 26 / 24;
const GEM_HEIGHT = 22 / 24;
const SHIELD =
  "M4,.75H36A3.25,3.25 0 0 1 39.25,4V27.25A18,18 0 0 1 21.25,45.25H18.75A18,18 0 0 1 .75,27.25V4A3.25,3.25 0 0 1 4,.75Z";
const SHIELD_WIDTH = 40 / 46;
const HEXAGON_ACROSS = Math.sqrt(3) / 2;
const HEXAGON_LINE = 2;
const MARK_ICON = 26 / 36;
const RING_REACH = 41.5 / 44;
const RING_ON_BUTTON = 0.8;
const RING_THICKNESS = 3.5 / 44;

const gemUrl = (color: UiColor): string =>
  drawnUrl(
    26,
    22,
    `<defs><linearGradient id='g' x1='.2' y1='0' x2='.8' y2='1'><stop offset='0' stop-color='${cssOf(blend(color, WHITE, 0.35))}'/><stop offset='.55' stop-color='${cssOf(color)}'/><stop offset='1' stop-color='${cssOf(blend(color, BLACK, 0.3))}'/></linearGradient></defs><polygon points='${GEM}' fill='url(#g)'/>`,
  );

const shieldUrl = (color: UiColor, well: UiColor): string =>
  drawnUrl(
    40,
    46,
    `<defs><radialGradient id='g' gradientUnits='userSpaceOnUse' cx='20' cy='19.3' r='33'><stop offset='0' stop-color='${cssOf(blend(well, color, 0.36))}'/><stop offset='.76' stop-color='${cssOf(well)}'/></radialGradient></defs><path d='${SHIELD}' fill='url(#g)' stroke='${cssOf(color)}' stroke-width='1.5'/>`,
  );

const medalTint = (colors: readonly string[], medal: MedalPlace): UiColor => colorOf(colors[medal - 1]!);

const isDimmed = (state: MarkState): boolean => state === "faint" || state === "locked";

const letteredAt = ({ type }: UiLook, size: number, isGem: boolean): UiTextStyle => {
  if (isGem) return type.badge;
  return size < 28 ? type.labelStrong : type.strong;
};

export const markOf = (look: UiLook) => {
  const { outlined } = overSceneOf(look);

  return ({
    iconUrl,
    sign,
    label,
    tip,
    size,
    medal,
    tint = medal ? medalTint(MEDAL_COLORS.faces, medal) : "lineStrong",
    rim = medal && medalTint(MEDAL_COLORS.rims, medal),
    state = "lit",
    ground: disc = "button",
    ring,
    shape = "round",
    badge,
    crownUrl,
    press,
    opensTip = false,
    expanded,
    named,
  }: MarkOptions): UiBox => {
    const { tone } = look;
    const color = tintOf(look, tint);
    const isGem = shape === "gem";
    const isFilled = sign !== undefined && state === "lit";
    const isShield = shape === "shield";
    const width = isGem ? size * GEM_WIDTH : isShield ? size * SHIELD_WIDTH : size;
    const height = isGem ? size * GEM_HEIGHT : size;
    const { icon: usualIcon, badgeOut } = SIZES[size];
    const icon = shape === "hexagon" || shape === "tile" ? size * MARK_ICON : usualIcon;
    const [right, bottom] = badge ? badgeOut : [0, 0];

    const edgeStrength = state === "faint" ? 0.5 : ring && !expanded ? 0.6 : 1;

    const isButton = press !== undefined || opensTip || expanded !== undefined;
    const waits = state === "waiting" && { glow: { color: withAlpha(color, 0.65), radius: 8 } };
    const roundPaint = (): UiPaint => {
      if (!isButton && !isFilled && disc === "button") return { ...waits };
      const { rest, chosen, off } = look.disc[disc];
      const ground = isFilled ? { fill: color, radius: size / 2 } : expanded ? chosen : isDimmed(state) ? off : rest;
      const edge = rim ? tintOf(look, rim) : isFilled ? blend(color, WHITE, 0.5) : fainter(color, edgeStrength);
      return {
        ...ground,
        ...(isFilled && { border: edge, borderWidth: rim ? 2 : 1.5 }),
        ...waits,
      };
    };
    const ground = (): UiNode => {
      if (shape === "tile") {
        const points = tileOutline({ width, height }, 1).join(" ");
        return image(
          drawnUrl(
            size,
            size,
            `<polygon points='${points}' fill='${cssOf(tone.well)}' stroke='${cssOf(color)}' stroke-width='2'/>`,
          ),
          size,
        );
      }
      if (shape === "hexagon") {
        const across = size * HEXAGON_ACROSS;
        const radius = (across - HEXAGON_LINE) / Math.sqrt(3);
        const cut = hexagon({ at: [0, 0], radius, fill: tone.well, line: color, lineWidth: HEXAGON_LINE });
        return { ...cut, offset: undefined };
      }
      if (!isGem && !isShield) return column([], { width, height, paint: roundPaint() });
      const url = isGem ? gemUrl(color) : shieldUrl(color, tone.well);
      return { ...image(url, width, { opacity: isDimmed(state) ? FAINT : 1 }), height };
    };
    const signInk = isFilled || isGem ? tone.dark : isDimmed(state) ? fainter(color, FAINT) : color;
    const inside =
      iconUrl === undefined
        ? text(sign!, letteredAt(look, size, isGem), signInk)
        : image(iconUrl, icon, { opacity: isDimmed(state) ? FAINT : 1 });
    const ringSize = size * RING_REACH * (isButton ? RING_ON_BUTTON : 1);
    const crown = Math.round(size * 0.6);
    const element: UiElement = {
      tag: isButton ? "button" : "span",
      label,
      tip,
      press,
      attributes: isButton
        ? {
            ...(expanded !== undefined && { "aria-expanded": String(expanded) }),
            ...(!press && !opensTip && { disabled: "" }),
          }
        : { role: "img" },
    };
    const own = named ? { width, height } : { width: width + right, height: height + bottom, element };

    const drawn = stack(
      [
        stack(
          [
            ground(),
            ring && {
              kind: "ring",
              width: ringSize,
              height: ringSize,
              thickness: size * RING_THICKNESS,
              share: Math.min(1, Math.max(0, ring.share)),
              color: tintOf(look, ring.tint),
              track: look.bar.ringTrack,
            },
            inside,
            crownUrl && { ...image(crownUrl, crown), offset: [0, -size / 2 - crown * 0.05] as const },
          ],
          { width, height, align: "center", justify: "center" },
        ),
        badge &&
          row([badgeOf(look)(badge)], {
            width: width + right,
            height: height + bottom,
            align: "end",
            justify: "end",
          }),
      ],
      own,
    );
    return named
      ? column([drawn, text(named.word, outlined(look.type.badge), look.tone.ink, { lines: 1 })], {
          width: named.width,
          gap: 4,
          align: "center",
          element,
        })
      : drawn;
  };
};
