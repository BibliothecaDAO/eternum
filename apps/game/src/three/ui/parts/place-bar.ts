import { SIGN_PICTURE } from "../../constants/kit-pictures";
import { titled, type UiLook } from "../ui-look";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiTextStyle } from "../ui-node";
import { textWidth } from "../ui-type";
import { placeFootOf, type PlaceFootOptions } from "./place-foot";
import { leanOf, placePieceOf, type PlaceWay, slopeAcross } from "./place-piece";
import { plateOf } from "./plate";

export interface PlaceDoor {
  word: string;
  iconUrl: string;
  href: string;
  line?: string;
  count?: number;
}

interface PlacePlay {
  word: string;
  spoken?: string;
  href?: string;
  press: () => void;
  signUrl?: string;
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

export interface PlaceBarScreen {
  width: number;
  phone: boolean;
}

const PHONE = {
  height: 72,
  play: { width: 116, height: 84, letters: 22, besideWord: 26 },
  gap: 4,
  icon: 28,
  sign: { width: 49, height: 44, across: 31, above: 26 },
  badge: [13, 2],
} as const;
const NARROW_PHONE = { ...PHONE, play: { ...PHONE.play, width: 108, letters: 20, besideWord: 24 } } as const;
const DESKTOP = {
  height: 84,
  play: { width: 300, height: 118, letters: 37, besideWord: 40 },
  gap: 7,
  icon: 44,
  sign: { width: 60, height: 53, across: 38, above: 25 },
  badge: [35, -3],
} as const;
const NARROW_UNDER = 370;
const WIDTH = { phoneMargin: 4, share: 0.75, least: 920, most: 1080 } as const;
const STACKED = { iconTop: 9, iconRise: 10, wordFoot: 26, wordRise: 17 } as const;
const LEAST_LETTERS = 12;
const BREAKS = /(?<=[-\s])/;
const BESIDE = { rise: 0.14, gap: 10, letters: 18, spacing: 0.5 } as const;

const measuresAt = ({ width, phone }: PlaceBarScreen) => {
  if (!phone) return DESKTOP;
  return width < NARROW_UNDER ? NARROW_PHONE : PHONE;
};

const barWidthAt = ({ width, phone }: PlaceBarScreen): number =>
  phone ? width - WIDTH.phoneMargin : Math.min(WIDTH.most, Math.max(WIDTH.least, width * WIDTH.share));

const doorElement = ({ word, href, count }: PlaceDoor, open: (href: string) => void, lit = false): UiElement => ({
  tag: "a",
  href,
  voice: "tab",
  label: count ? `${word}, ${count}` : word,
  attributes: lit ? { "aria-current": "page" } : undefined,
  press: () => open(href),
});

export const placeBarOf = (look: UiLook) => {
  const { type, tone } = look;
  const plate = plateOf(look);
  const { placePiece, piece, picture } = placePieceOf(look);
  const large: UiTextStyle = { ...type.labelStrong, size: BESIDE.letters, line: 22, spacing: BESIDE.spacing };

  const placeFoot = placeFootOf(look);

  function placeBar(options: PlaceFootOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceBarOptions, screen: PlaceBarScreen): UiBox;
  function placeBar(options: PlaceBarOptions | PlaceFootOptions, screen: PlaceBarScreen): UiBox {
    return "switching" in options
      ? placeFoot(options, screen.phone ? screen.width : undefined)
      : homeBar(options, screen);
  }

  const homeBar = (options: PlaceBarOptions, screen: PlaceBarScreen): UiBox => {
    const { label, play, before, after, chosen, open } = options;
    const { phone } = screen;
    const measures = measuresAt(screen);
    const { height, gap, icon } = measures;
    const width = barWidthAt(screen);
    const depth = slopeAcross(height);
    const step = (width - measures.play.width) / 4;
    const doorWidth = step - gap + depth;
    const flat = doorWidth - depth;
    const signRise = play?.signUrl === undefined ? 0 : measures.sign.above;
    const top = signRise + (measures.play.height - height) / 2;

    const besideWord = ({ word, line, ...door }: ReturnType<typeof viewOf>, way: PlaceWay): UiBox =>
      row(
        [
          picture(door, icon),
          column([
            text(word.toUpperCase(), large, tone.ink, { lines: 1 }),
            line !== undefined && text(line.toUpperCase(), type.labelStrong, tone.muted, { lines: 1 }),
          ]),
        ],
        {
          width: flat,
          height,
          gap: BESIDE.gap,
          align: "center",
          justify: "center",
          offset: [leanOf(way, height, height * BESIDE.rise), 0],
        },
      );

    const viewOf = (door: PlaceDoor) => ({
      ...door,
      count: door.count ? { word: String(door.count) } : undefined,
      countAt: measures.badge,
    });

    const chevron = (door: PlaceDoor, way: PlaceWay, x: number): UiBox => {
      const chosenHere = door.href === chosen;
      const size = { ...STACKED, width: doorWidth, height, icon };
      const standing = {
        way,
        key: door.href,
        offset: [x, top] as const,
        chosen: chosenHere,
        element: doorElement(door, open, chosenHere),
      };
      const view = viewOf(door);
      return phone ? placePiece({ ...view, ...standing }, size) : piece([besideWord(view, way)], standing, size);
    };

    return stack(
      [
        ...before.map((door, index) => chevron(door, "left", index * step)),
        ...after.map((door, index) => chevron(door, "right", width - (2 - index) * step + gap - depth)),
        play && playPlate(play, measures, [(width - measures.play.width) / 2, signRise]),
      ],
      {
        width,
        height: signRise + measures.play.height,
        element: { tag: "div", label, attributes: { role: "navigation" } },
      },
    );
  };

  const playPlate = (
    { word, spoken = word, href, press, signUrl, disabled = false }: PlacePlay,
    { play, sign }: ReturnType<typeof measuresAt>,
    offset: readonly [number, number],
  ): UiBox => {
    const { width, height, letters, besideWord } = play;
    const usual = { ...titled(type.title), size: letters, line: Math.round(letters * 1.2) };
    const room = width - besideWord * 2;
    const fitting = (part: string) => Math.min(letters, Math.floor((letters * room) / textWidth(part, usual)));
    const lines = fitting(word) < LEAST_LETTERS ? word.split(BREAKS) : [word];
    const size = Math.min(...lines.map(fitting));
    const style = { ...usual, size, line: Math.round(size * 1.2) };
    const orderSign = signUrl !== undefined && {
      ...stack([image(SIGN_PICTURE, sign.width, { height: sign.height }), image(signUrl, sign.across)], {
        width: sign.width,
        height: sign.height,
        align: "center",
        justify: "center",
        silent: true,
      }),
      offset: [(width - sign.width) / 2, -sign.above] as const,
    };
    return plate(
      stack(
        [
          column(
            lines.map((part) => text(part.trim(), style, disabled ? tone.muted : tone.ink, { lines: 1 })),
            { width, height, align: "center", justify: "center" },
          ),
          orderSign,
        ],
        {
          key: "play",
          width,
          height,
          offset,
          element: disabled
            ? { tag: "button", label: spoken, attributes: { disabled: "" } }
            : { tag: href === undefined ? "button" : "a", href, label: spoken, voice: "click", press },
        },
      ),
      { face: "play", off: disabled },
    );
  };

  return placeBar;
};
