import { sharedWords } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import { badge, button, iconButton, plate, portrait, price, TONE, TYPE } from "@/three/ui/ui-kit";
import {
  colorOf,
  column,
  image,
  row,
  stack,
  text,
  type UiBox,
  type UiElement,
  type UiNode,
  withAlpha,
} from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import type { HomeNews } from "./home-news";

export interface Door {
  icon: IconMeaning;
  word: string;
  href: string;
  count?: number;
}

export interface HomeFacts {
  player: { name: string; portraitUrl: string | null; place: string | null } | null;
  purse: { lords: string | null; fragments: string | null } | null;
  signIn: (() => void) | null;
  news: HomeNews | null;
  failure: { line: string; retry: () => void } | null;
  play: { note: string | null; href: string };
  doors: readonly Door[];
  settings: Door;
  walletHref: string;
  shopHref: string;
  profileHref: string;
  follow: (href: string) => void;
}

const SHADE = { top: colorOf("#1b1420"), foot: colorOf("#120a06") };
const PLATE_HEIGHT = 44;
const DOOR = { width: 116, height: 66 };
const PLAY = { phone: 262, desktop: 320, height: 72 };
const BAR_MARGIN = 8;

const linkTo = (href: string, follow: HomeFacts["follow"], label?: string): UiElement => ({
  tag: "a",
  href,
  label,
  voice: "click",
  press: () => follow(href),
});

const shade = (width: number, height: number, from: "top" | "foot", power: number): UiBox => {
  const dark = withAlpha(SHADE[from], power);
  const clear = withAlpha(SHADE[from], 0);
  return column([], {
    width,
    height,
    silent: true,
    paint: from === "top" ? { fill: dark, fillTo: clear } : { fill: clear, fillTo: dark },
  });
};

const nameplate = ({ name, portraitUrl, place }: NonNullable<HomeFacts["player"]>, facts: HomeFacts): UiBox =>
  plate(
    row(
      [
        portrait(portraitUrl, false, 40),
        column(
          [
            text(name, TYPE.strong, TONE.ink, { lines: 1, writtenByPlayer: true, shrink: true }),
            place !== null && text(place, TYPE.label, TONE.gold, { lines: 1 }),
          ],
          { shrink: true },
        ),
      ],
      {
        height: PLATE_HEIGHT,
        shrink: true,
        gap: 8,
        pad: [0, 14, 0, 4],
        align: "center",
        element: linkTo(facts.profileHref, facts.follow),
      },
    ),
    { face: "button" },
  );

const purse = ({ lords, fragments }: NonNullable<HomeFacts["purse"]>, facts: HomeFacts): UiBox => {
  const lordsAmount = lords !== null && {
    ...price({ amounts: [{ iconUrl: iconUrl("lords"), value: lords, label: sharedWords.lords }] }),
    height: PLATE_HEIGHT,
    element: linkTo(facts.walletHref, facts.follow, `${lords} ${sharedWords.lords}`),
  };
  const fragmentsAmount =
    fragments !== null &&
    price({ amounts: [{ iconUrl: iconUrl("fragment"), value: fragments, label: sharedWords.fragments.other }] });
  return plate(
    row(
      [
        lordsAmount,
        fragmentsAmount,
        iconButton(words.app.shop, iconUrl("plus"), () => facts.follow(facts.shopHref), { size: "small" }),
      ],
      { height: PLATE_HEIGHT, gap: 10, pad: [0, 6, 0, 10], align: "center" },
    ),
    { face: "button" },
  );
};

const newsPlate = ({ icon, title, line, danger, action }: HomeNews): UiBox => {
  const words = column(
    [text(title, TYPE.strong, TONE.ink, { lines: 1 }), text(line, TYPE.label, TONE.muted, { lines: 1 })],
    { grow: 1, shrink: true },
  );
  return plate(
    row(
      [
        image(iconUrl(icon), 34),
        words,
        action && button(action.word, action.press, { kind: "primary", size: "small", busy: action.busy }),
      ],
      {
        grow: 1,
        height: 56,
        gap: 8,
        pad: [0, 10, 0, 12],
        align: "center",
        element: { tag: "section", label: title, attributes: { role: danger ? "alert" : "status" } },
      },
    ),
    { face: "strip", ...(danger && { edge: "bad", edgeWidth: 2 }) },
  );
};

const door = ({ icon, word, href, count }: Door, follow: HomeFacts["follow"], width: number, size: number): UiBox => {
  const picture: UiNode = image(iconUrl(icon), size);
  const counted = count ? { ...badge({ word: String(count) }), offset: [size - 8, -4] as const } : null;
  return column([stack([picture, counted]), text(word, TYPE.tab, TONE.ink, { lines: 1 })], {
    key: href,
    width,
    gap: 4,
    align: "center",
    justify: "center",
    element: linkTo(href, follow, count ? `${word}, ${count}` : word),
  });
};

const doorBar = ({ doors, settings, follow }: HomeFacts, { width, phone }: PlaceScreen): UiBox => {
  const shown = phone ? doors : [...doors, settings];
  const wide = phone ? width - BAR_MARGIN * 2 : shown.length * DOOR.width;
  const each = (wide - BAR_MARGIN) / shown.length;
  return plate(
    row(
      shown.map((one) => ({ ...door(one, follow, each, 32), height: DOOR.height })),
      { width: wide, height: DOOR.height, justify: "center", element: { tag: "section", label: words.app.play } },
    ),
  );
};

const playPlate = ({ play: { note, href }, follow }: HomeFacts, phone: boolean): UiBox =>
  plate(
    column(
      [
        text(words.app.play.toUpperCase(), TYPE.display, TONE.ink, { lines: 1 }),
        note !== null && text(note, TYPE.label, TONE.ink, { lines: 1 }),
      ],
      {
        width: phone ? PLAY.phone : PLAY.desktop,
        height: PLAY.height,
        align: "center",
        justify: "center",
        element: linkTo(href, follow, [words.app.play, note].filter(Boolean).join(", ")),
      },
    ),
    { face: "gold" },
  );

const failurePlate = ({ line, retry }: NonNullable<HomeFacts["failure"]>): UiBox =>
  plate(
    row([text(line, TYPE.label, TONE.ink, { shrink: true }), button(words.tryAgain, retry, { size: "small" })], {
      gap: 10,
      pad: [8, 10, 8, 14],
      align: "center",
      element: { tag: "div", attributes: { role: "alert" } },
    }),
    { face: "strip" },
  );

export const homeScreen = (facts: HomeFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const edge = phone ? 12 : 20;
  const inside = width - edge * 2;
  const settings = phone && plate({ ...door(facts.settings, facts.follow, 68, 28), height: 56 }, { face: "button" });
  const head = row(
    [
      facts.player && nameplate(facts.player, facts),
      facts.signIn && button(words.app.signIn, facts.signIn, { iconUrl: iconUrl("person") }),
      facts.purse && purse(facts.purse, facts),
      !facts.player && settings,
    ],
    { width: inside, gap: 8, justify: "between" },
  );
  const news = facts.news && row([newsPlate(facts.news)], phone ? { grow: 1, shrink: true } : { width: 340 });
  const under = row([news ?? column([], { grow: 1 }), facts.player && settings], { width: inside, gap: 8 });
  return stack(
    [
      shade(width, 120, "top", 0.45),
      column([shade(width, phone ? 250 : 200, "foot", 0.7)], { width, height, justify: "end", silent: true }),
      column([head, under, facts.failure && failurePlate(facts.failure)], {
        width,
        gap: 14,
        pad: [edge, edge, 0, edge],
      }),
      column([playPlate(facts, phone), doorBar(facts, screen)], {
        width,
        height,
        gap: 18,
        pad: [0, 0, BAR_MARGIN, 0],
        align: "center",
        justify: "end",
      }),
    ],
    { width, height },
  );
};
