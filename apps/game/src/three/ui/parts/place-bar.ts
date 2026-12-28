import { onBigButton, type UiLook } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiTextStyle } from "../ui-node";
import { textOverhang, textWidth } from "../ui-type";
import { barDivider } from "./bar-divider";
import { cornerBadgeOf } from "./badge";
import { placeCornerOf, type PlaceCornerOptions } from "./place-corner";
import { placeFootOf, type PlaceFootOptions } from "./place-foot";
import { LIT_ICON, litPartOf } from "./lit-part";
import { plateOf } from "./plate";

export interface PlaceDoor {
  word: string;
  iconUrl: string;
  href: string;
  count?: number;
  news?: string;
  isOpen?: boolean;
}

interface PlaceMiddle {
  word: string;
  spoken?: string;
  href?: string;
  press: () => void;
  leadsBack?: boolean;
}

interface PlaceBarOptions {
  label: string;
  middle: PlaceMiddle;
  before: readonly [PlaceDoor, PlaceDoor];
  after: readonly [PlaceDoor, PlaceDoor];
  open: (href: string) => void;
}

interface PlaceBarScreen {
  width: number;
  phone: boolean;
}

const DESKTOP = {
  width: 710,
  rail: 68,
  middle: { width: 202, height: 82, letters: 29, sidePad: 18 },
  hang: 6,
  door: { icon: 36, letters: 16, gap: 7, inset: 5 },
} as const;
const PHONE = {
  width: 374,
  rail: 66,
  middle: { width: 106, height: 80, letters: 23, sidePad: 10 },
  hang: 6,
  door: { icon: 31, letters: 14, gap: 0, inset: 4 },
} as const;
const NARROW_PHONE = { ...PHONE, width: 348, middle: { ...PHONE.middle, width: 102, letters: 22 } } as const;
const NARROW_UNDER = 376;
const LEAST_LETTERS = 12;
const LINE_SHARE = 1.2;
const MIDDLE_ROOM = 8;
const HOME = { letters: 0.9, proud: 4 } as const;

const NEWS_SIGN = "!";
const BREAKS = /(?<=[-\s])/;

const measuresAt = ({ width, phone }: PlaceBarScreen) => {
  if (!phone) return DESKTOP;
  return width < NARROW_UNDER ? NARROW_PHONE : PHONE;
};
type Measures = ReturnType<typeof measuresAt>;

const homeTile = ({ middle, rail }: Measures) => ({
  ...middle,
  height: rail + HOME.proud * 2,
  letters: Math.floor(middle.letters * HOME.letters),
  proud: HOME.proud,
});

const startTile = ({ middle, rail, hang }: Measures) => ({ ...middle, proud: middle.height - hang - rail });
type MiddleTile = ReturnType<typeof homeTile> | ReturnType<typeof startTile>;

const barHeight = ({ proud }: MiddleTile, { rail, hang }: Measures): number => proud + rail + hang;

export const COMPUTER_BAR = { width: DESKTOP.width, height: DESKTOP.middle.height - DESKTOP.hang };
export const PHONE_BAR_HEIGHT = PHONE.middle.height - PHONE.hang;
export const placeBarHang = (phone: boolean): number => (phone ? PHONE : DESKTOP).hang;
export const homeBarHeight = (phone: boolean): number => {
  const measures = phone ? PHONE : DESKTOP;
  return barHeight(homeTile(measures), measures);
};

const doorElement = (
  { word, href, count, news }: Omit<PlaceDoor, "iconUrl">,
  open: (href: string) => void,
  lit: boolean,
): UiElement => ({
  tag: "a",
  href,
  voice: "tab",
  label: [word, count || undefined, news].filter(Boolean).join(", "),
  attributes: lit ? { "aria-current": "page" } : undefined,
  press: () => open(href),
});

export const placeBarOf = (look: UiLook) => {
  const { type, tone } = look;
  const plate = plateOf(look);
  const litPart = litPartOf(look);
  const cornerBadge = cornerBadgeOf(look);
  const placeFoot = placeFootOf(look);
  const placeCorner = placeCornerOf(look);

  function placeBar(options: PlaceFootOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceCornerOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceBarOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceBarOptions | PlaceCornerOptions | PlaceFootOptions, screen: PlaceBarScreen): UiBox {
    if ("corner" in options) return placeCorner(options, screen.phone);
    return "switching" in options ? placeFoot(options, screen) : homeBar(options, screen);
  }

  const homeBar = ({ label, middle, before, after, open }: PlaceBarOptions, screen: PlaceBarScreen): UiBox => {
    const measures = measuresAt(screen);
    const { width, rail } = measures;
    const tile = (middle.leadsBack ? homeTile : startTile)(measures);
    const { width: across, proud: top } = tile;
    const side = (width - across) / 2;
    const doorWidth = side / before.length;
    const doorsFrom = (doors: readonly PlaceDoor[], start: number) =>
      doors.map((each, index) => {
        const left = start + index * doorWidth;
        const cut = left === 0 ? "left" : left + doorWidth === width ? "right" : undefined;
        return doorOn(each, measures, { at: [left, top], width: doorWidth, cut, phone: screen.phone }, open);
      });
    const lineAt = (x: number) => barDivider(tone.gold, x, top + rail / 2, 24);
    const marksOf = (doors: readonly PlaceDoor[], start: number) =>
      doors.map(({ word, count, news }, index) => {
        const said = count ? String(count) : news && NEWS_SIGN;
        const right = start + (index + 1) * doorWidth;
        const stands = right === width ? "alone" : "joined";
        return said && { ...cornerBadge({ word: said, isNews: !count }, { right, top, stands }), key: `mark-${word}` };
      });
    return stack(
      [
        plate(stack([], { key: "rail", width, height: rail, offset: [0, top], element: { tag: "div" } }), {
          face: "panel",
        }),
        ...doorsFrom(before, 0),
        ...doorsFrom(after, side + across),
        lineAt(doorWidth),
        lineAt(width - doorWidth),
        middleTile(middle, tile, side),
        ...marksOf(before, 0),
        ...marksOf(after, side + across),
      ],
      { width, height: barHeight(tile, measures), element: { tag: "div", label, attributes: { role: "navigation" } } },
    );
  };

  const doorOn = (
    { word, iconUrl, count, news, href, isOpen = false }: PlaceDoor,
    { rail, door }: Measures,
    {
      at,
      width,
      cut,
      phone,
    }: { at: readonly [number, number]; width: number; cut: "left" | "right" | undefined; phone: boolean },
    open: (href: string) => void,
  ): UiBox => {
    const { icon, letters, gap, inset } = door;
    const style: UiTextStyle = { ...type.labelStrong, size: letters, line: Math.round(letters + 2) };
    const inside = [
      stack([image(iconUrl, icon, { bright: isOpen ? LIT_ICON : 1 })], { width: icon, height: icon, lifts: true }),
      text(word, style, isOpen ? tone.gold : tone.ink, { lines: 1 }),
    ];
    const seat = { gap, align: "center", justify: "center", grow: 1 } as const;
    const size = { width: width - (cut ? inset : 0), height: rail - inset * 2 };
    const face = stack([(phone ? column : row)(inside, { ...seat, ...size })], {
      ...size,
      offset: [cut === "left" ? inset : 0, inset],
    });
    const part = stack([face], {
      key: word,
      width,
      height: rail,
      offset: at,
      hover: isOpen ? undefined : look.bare.hover,
      element: doorElement({ word, href, count, news }, open, isOpen),
    });
    return isOpen ? litPart(part, cut) : part;
  };

  const middleTile = (
    { word, spoken = word, href, press, leadsBack = false }: PlaceMiddle,
    { width, height, letters, sidePad }: MiddleTile,
    x: number,
  ): UiBox => {
    const usual = { ...onBigButton(type.title), size: letters, line: Math.round(letters * LINE_SHARE) };
    const room = width - sidePad * 2;
    const inkWidth = (part: string) => {
      const { left, right } = textOverhang(part, usual);
      return left + textWidth(part, usual) + right;
    };
    const fitting = (part: string) => Math.min(letters, Math.floor((letters * room) / inkWidth(part)));
    const lines = fitting(word) < LEAST_LETTERS ? word.split(BREAKS) : [word];
    const tallest = Math.floor((height - MIDDLE_ROOM * 2) / (lines.length * LINE_SHARE));
    const size = Math.min(tallest, ...lines.map(fitting));
    const style = { ...usual, size, line: Math.round(size * LINE_SHARE) };
    const centredByItsInk = (part: string): UiBox => {
      const { left, right } = textOverhang(part, style);
      return row([text(part, style, tone.ink, { lines: 1 })], { pad: [0, right, 0, left] });
    };
    return plate(
      column(
        lines.map((part) => centredByItsInk(part.trim())),
        {
          key: "middle",
          width,
          height,
          offset: [x, 0],
          align: "center",
          justify: "center",
          element: {
            tag: href === undefined ? "button" : "a",
            href,
            label: spoken,
            voice: leadsBack ? "tab" : "play",
            press,
          },
        },
      ),
      { face: leadsBack ? "block" : "play" },
    );
  };

  return placeBar;
};
