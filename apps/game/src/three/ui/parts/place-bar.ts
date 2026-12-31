import { onBigButton, type UiLook } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiTextStyle } from "../ui-node";
import { textOverhang, textWidth } from "../ui-type";
import { outlinedIn } from "./outlined";
import { cornerBadgeOf } from "./badge";
import { placeCornerOf, type PlaceCornerOptions } from "./place-corner";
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
  href?: string;
  press: () => void;
}

interface PlaceBarOptions {
  label: string;
  middle: PlaceMiddle;
  before: readonly PlaceDoor[];
  after: readonly PlaceDoor[];
  open: (href: string) => void;
}

interface PlaceBarScreen {
  width: number;
  phone: boolean;
}

const DESKTOP = { width: 202, height: 76, letters: 26, sidePad: 18 } as const;
const PHONE = {
  width: 374,
  rail: 66,
  middle: { width: 98, height: 74, letters: 20, sidePad: 10 },
  door: { icon: 24, letters: 14, gap: 4, inset: 4 },
} as const;
const NARROW_PHONE = { ...PHONE, width: 348, middle: { ...PHONE.middle, width: 88, letters: 19 } } as const;
const NARROW_UNDER = 376;
const LEAST_LETTERS = 12;
const LINE_SHARE = 1.2;
const MIDDLE_ROOM = 8;

const NEWS_SIGN = "!";
const BREAKS = /(?<=[-\s])/;

type Measures = typeof PHONE | typeof NARROW_PHONE;
type MiddleTile = Measures["middle"] | typeof DESKTOP;

export const COMPUTER_BAR = DESKTOP;
export const PHONE_BAR_HEIGHT = PHONE.middle.height;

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
  const placeCorner = placeCornerOf(look);

  function placeBar(options: PlaceCornerOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceBarOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceBarOptions | PlaceCornerOptions, screen: PlaceBarScreen): UiBox {
    if ("corner" in options) return placeCorner(options, screen.phone);
    if (!screen.phone) {
      const { middle } = options;
      return stack([middleTile(middle, DESKTOP, 0)], {
        width: DESKTOP.width,
        height: DESKTOP.height,
        element: { tag: "div", label: middle.word, attributes: { role: "navigation" } },
      });
    }
    return phoneBar(options, screen.width < NARROW_UNDER ? NARROW_PHONE : PHONE);
  }

  const phoneBar = ({ label, middle, before, after, open }: PlaceBarOptions, measures: Measures): UiBox => {
    const { width, middle: tile, rail } = measures;
    const across = tile.width;
    const top = (tile.height - rail) / 2;
    const side = (width - across) / 2;
    const doorsFrom = (doors: readonly PlaceDoor[], start: number) =>
      doors.map((each, index) => {
        const doorWidth = side / doors.length;
        const left = start + index * doorWidth;
        const cut = left === 0 ? "left" : left + doorWidth === width ? "right" : undefined;
        return doorOn(each, measures, { at: [left, top], width: doorWidth, cut }, open);
      });
    const marksOf = (doors: readonly PlaceDoor[], start: number) =>
      doors.map(({ word, count, news }, index) => {
        const said = count ? String(count) : news && NEWS_SIGN;
        const right = start + (index + 1) * (side / doors.length);
        const stands = right === width ? "alone" : "joined";
        return said && { ...cornerBadge({ word: said, isNews: !count }, { right, top, stands }), key: `mark-${word}` };
      });
    return stack(
      [
        ...doorsFrom(before, 0),
        ...doorsFrom(after, side + across),
        middleTile(middle, tile, side),
        ...marksOf(before, 0),
        ...marksOf(after, side + across),
      ],
      { width, height: tile.height, element: { tag: "div", label, attributes: { role: "navigation" } } },
    );
  };

  const doorOn = (
    { word, iconUrl, count, news, href, isOpen = false }: PlaceDoor,
    { rail, door }: Measures,
    { at, width, cut }: { at: readonly [number, number]; width: number; cut: "left" | "right" | undefined },
    open: (href: string) => void,
  ): UiBox => {
    const { icon, letters, gap, inset } = door;
    const style: UiTextStyle = { ...type.labelStrong, size: letters, line: Math.round(letters + 2) };
    const inside = [
      stack([image(iconUrl, icon, { bright: isOpen ? LIT_ICON : 1 })], { width: icon, height: icon, lifts: true }),
      text(word, outlinedIn(look)(style), isOpen ? tone.gold : tone.ink, { lines: 1, leastSize: 10 }),
    ];
    const seat = { gap, align: "center", justify: "center", grow: 1 } as const;
    const size = { width: width - (cut ? inset : 0), height: rail - inset * 2 };
    const face = stack([column(inside, { ...seat, ...size })], {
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
    { word, href, press }: PlaceMiddle,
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
            label: word,
            voice: "tab",
            press,
          },
        },
      ),
      { face: "block" },
    );
  };

  return placeBar;
};
