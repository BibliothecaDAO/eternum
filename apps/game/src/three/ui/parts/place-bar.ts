import { titled, type UiLook } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiTextStyle } from "../ui-node";
import { textOverhang, textWidth } from "../ui-type";
import { cornerBadgeOf } from "./badge";
import { placeCornerOf, type PlaceCornerOptions } from "./place-corner";
import { placeFootOf, type PlaceFootOptions } from "./place-foot";
import { plateOf } from "./plate";

export interface PlaceDoor {
  word: string;
  iconUrl: string;
  href: string;
  count?: number;
  news?: string;
  isOpen?: boolean;
}

interface PlacePlay {
  word: string;
  spoken?: string;
  href?: string;
  press: () => void;
  disabled?: boolean;
}

interface PlaceBarOptions {
  label: string;
  play: PlacePlay | null;
  before: readonly [PlaceDoor, PlaceDoor];
  after: readonly [PlaceDoor, PlaceDoor];
  open: (href: string) => void;
}

interface PlaceBarScreen {
  width: number;
  phone: boolean;
}

const DESKTOP = {
  width: 700,
  rail: 66,
  play: { width: 212, height: 100, letters: 36, sidePad: 26 },
  hang: 10,
  door: { icon: 40, letters: 16, gap: 7, inset: 5 },
} as const;
const PHONE = {
  width: 378,
  rail: 64,
  play: { width: 112, height: 84, letters: 25, sidePad: 13 },
  hang: 7,
  door: { icon: 38, letters: 12.5, gap: 0, inset: 4 },
} as const;
const NARROW_PHONE = { ...PHONE, width: 348, play: { ...PHONE.play, width: 104, letters: 23 } } as const;
const NARROW_UNDER = 376;
const LEAST_LETTERS = 12;
const LINE_SHARE = 1.2;
const PLAY_ROOM = 8;
const NEWS_SIGN = "!";
const BREAKS = /(?<=[-\s])/;

const measuresAt = ({ width, phone }: PlaceBarScreen) => {
  if (!phone) return DESKTOP;
  return width < NARROW_UNDER ? NARROW_PHONE : PHONE;
};
type Measures = ReturnType<typeof measuresAt>;

export const COMPUTER_BAR = { width: DESKTOP.width, height: DESKTOP.play.height - DESKTOP.hang };
export const placeBarHang = (phone: boolean): number => (phone ? PHONE : DESKTOP).hang;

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

  const homeBar = ({ label, play, before, after, open }: PlaceBarOptions, screen: PlaceBarScreen): UiBox => {
    const measures = measuresAt(screen);
    const { width, rail, hang } = measures;
    const { width: middle, height } = measures.play;
    const side = (width - middle) / 2;
    const top = height - hang - rail;
    const doorWidth = side / before.length;
    const doorsFrom = (doors: readonly PlaceDoor[], start: number) =>
      doors.map((each, index) =>
        doorOn(each, measures, { at: [start + index * doorWidth, top], width: doorWidth, phone: screen.phone }, open),
      );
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
        ...doorsFrom(after, side + middle),
        play && playTile(play, measures, side),
        ...marksOf(before, 0),
        ...marksOf(after, side + middle),
      ],
      { width, height, element: { tag: "div", label, attributes: { role: "navigation" } } },
    );
  };

  const doorOn = (
    { word, iconUrl, count, news, href, isOpen = false }: PlaceDoor,
    { rail, door }: Measures,
    { at, width, phone }: { at: readonly [number, number]; width: number; phone: boolean },
    open: (href: string) => void,
  ): UiBox => {
    const { icon, letters, gap, inset } = door;
    const style: UiTextStyle = { ...type.labelStrong, size: letters, line: Math.round(letters + 2) };
    const inside = [
      stack([image(iconUrl, icon)], { width: icon, height: icon, lifts: true }),
      text(word, style, isOpen ? tone.gold : tone.ink, { lines: 1 }),
    ];
    const seat = { gap, align: "center", justify: "center", grow: 1 } as const;
    const size = { width: width - inset * 2, height: rail - inset * 2 };
    const face = stack([(phone ? column : row)(inside, { ...seat, ...size })], {
      ...size,
      offset: [inset, inset],
    });
    return stack([isOpen ? plate(face, { face: "placeDoor", chosen: true }) : face], {
      key: word,
      width,
      height: rail,
      offset: at,
      hover: isOpen ? undefined : look.bare.hover,
      element: doorElement({ word, href, count, news }, open, isOpen),
    });
  };

  const playTile = (
    { word, spoken = word, href, press, disabled = false }: PlacePlay,
    { play }: Measures,
    x: number,
  ): UiBox => {
    const { width, height, letters, sidePad } = play;
    const usual = { ...titled(type.title), size: letters, line: Math.round(letters * LINE_SHARE) };
    const room = width - sidePad * 2;
    const inkWidth = (part: string) => {
      const { left, right } = textOverhang(part, usual);
      return left + textWidth(part, usual) + right;
    };
    const fitting = (part: string) => Math.min(letters, Math.floor((letters * room) / inkWidth(part)));
    const lines = fitting(word) < LEAST_LETTERS ? word.split(BREAKS) : [word];
    const tallest = Math.floor((height - PLAY_ROOM * 2) / (lines.length * LINE_SHARE));
    const size = Math.min(tallest, ...lines.map(fitting));
    const style = { ...usual, size, line: Math.round(size * LINE_SHARE) };
    const centredByItsInk = (part: string): UiBox => {
      const { left, right } = textOverhang(part, style);
      return row([text(part, style, disabled ? tone.muted : tone.ink, { lines: 1 })], { pad: [0, right, 0, left] });
    };
    return plate(
      column(
        lines.map((part) => centredByItsInk(part.trim())),
        {
          key: "play",
          width,
          height,
          offset: [x, 0],
          align: "center",
          justify: "center",
          element: disabled
            ? { tag: "button", label: spoken, attributes: { disabled: "" } }
            : { tag: href === undefined ? "button" : "a", href, label: spoken, voice: "play", press },
        },
      ),
      { face: "play", off: disabled },
    );
  };

  return placeBar;
};
