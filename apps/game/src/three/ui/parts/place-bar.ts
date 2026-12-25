import { titled, type UiLook } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiTextStyle } from "../ui-node";
import { textOverhang, textWidth } from "../ui-type";
import { badgeOf } from "./badge";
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
  chosen: string | null;
  open: (href: string) => void;
}

interface PlaceBarScreen {
  width: number;
  phone: boolean;
}

const DESKTOP = {
  door: { width: 98, height: 100, icon: 66, iconTop: 6, letters: 16, wordFoot: 10, lift: 7 },
  play: { width: 264, height: 118, letters: 42, sidePad: 40 },
  gap: 10,
  badge: { right: -9, top: -11 },
} as const;
const PHONE = {
  door: { width: 58, height: 74, icon: 42, iconTop: 5, letters: 12.5, wordFoot: 8, lift: 8 },
  play: { width: 118, height: 92, letters: 26, sidePad: 14 },
  gap: 6,
  badge: { right: -5, top: -10 },
} as const;
const NARROW_PHONE = {
  ...PHONE,
  door: { ...PHONE.door, width: 54 },
  play: { ...PHONE.play, width: 106, letters: 24 },
  gap: 5,
} as const;
const NARROW_UNDER = 376;
const LEAST_LETTERS = 12;
const NEWS_SIGN = "!";
const BREAKS = /(?<=[-\s])/;

const measuresAt = ({ width, phone }: PlaceBarScreen) => {
  if (!phone) return DESKTOP;
  return width < NARROW_UNDER ? NARROW_PHONE : PHONE;
};
type Measures = ReturnType<typeof measuresAt>;

const barWidthOf = ({ door, play, gap }: Measures): number => play.width + 4 * (door.width + gap);
export const COMPUTER_BAR = { width: barWidthOf(DESKTOP), height: DESKTOP.play.height };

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
  const badge = badgeOf(look);
  const placeFoot = placeFootOf(look);
  const placeCorner = placeCornerOf(look);

  function placeBar(options: PlaceFootOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceCornerOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceBarOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceBarOptions | PlaceCornerOptions | PlaceFootOptions, screen: PlaceBarScreen): UiBox {
    if ("corner" in options) return placeCorner(options, screen.phone);
    return "switching" in options ? placeFoot(options, screen) : homeBar(options, screen);
  }

  const homeBar = ({ label, play, before, after, chosen, open }: PlaceBarOptions, screen: PlaceBarScreen): UiBox => {
    const measures = measuresAt(screen);
    const { door, gap } = measures;
    const width = barWidthOf(measures);
    const step = door.width + gap;
    return stack(
      [
        ...before.map((each, index) => doorTile(each, measures, index * step, chosen, open)),
        play && playTile(play, measures, before.length * step),
        ...after.map((each, index) =>
          doorTile(each, measures, width - (after.length - index) * step + gap, chosen, open),
        ),
      ],
      {
        width,
        height: measures.play.height,
        element: { tag: "div", label, attributes: { role: "navigation" } },
      },
    );
  };

  const doorTile = (
    { word, iconUrl, count, news, href, isOpen: opened = false }: PlaceDoor,
    { door, play, badge: seat }: Measures,
    x: number,
    chosen: string | null,
    open: (href: string) => void,
  ): UiBox => {
    const { width, height, icon, iconTop, letters, wordFoot, lift } = door;
    const isOpen = opened || href === chosen;
    const style: UiTextStyle = { ...type.labelStrong, size: letters, line: Math.round(letters + 3) };
    const said = count ? String(count) : news && NEWS_SIGN;
    const mark = said ? badge({ word: said, isNews: !count, size: "large" }) : null;
    const tile = plate(
      stack(
        [
          row([image(iconUrl, icon)], { width, justify: "center", offset: [0, iconTop], lifts: true }),
          row([text(word, style, tone.ink, { lines: 1 })], {
            width,
            justify: "center",
            offset: [0, height - wordFoot - style.line],
          }),
        ],
        { width, height, element: doorElement({ word, href, count, news }, open, isOpen) },
      ),
      { face: "placeDoor", chosen: isOpen },
    );
    return stack(
      [tile, mark && { ...mark, untouched: true, offset: [width - seat.right - (mark.width ?? 0), seat.top] }],
      {
        key: href,
        width,
        height,
        offset: [x, play.height - lift - height],
      },
    );
  };

  const playTile = (
    { word, spoken = word, href, press, disabled = false }: PlacePlay,
    { play }: Measures,
    x: number,
  ): UiBox => {
    const { width, height, letters, sidePad } = play;
    const usual = { ...titled(type.title), size: letters, line: Math.round(letters * 1.2) };
    const room = width - sidePad * 2;
    const inkWidth = (part: string) => {
      const { left, right } = textOverhang(part, usual);
      return left + textWidth(part, usual) + right;
    };
    const fitting = (part: string) => Math.min(letters, Math.floor((letters * room) / inkWidth(part)));
    const lines = fitting(word) < LEAST_LETTERS ? word.split(BREAKS) : [word];
    const size = Math.min(...lines.map(fitting));
    const style = { ...usual, size, line: Math.round(size * 1.2) };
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
