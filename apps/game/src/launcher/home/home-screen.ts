import { formatOrdinal } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import { badge, bigButton, button, plate, portrait, shade, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiElement, type UiNode } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { inviteCard, unknownLinkNotice } from "../invite/invite-card";
import type { InviteFacts } from "../invite/invite-facts";
import { failurePlate, type PlaceFailure } from "../place-failure";
import { pursePlate } from "../place-frame";
import type { Purse } from "../use-purse";
import type { HomeNews } from "./home-news";

export interface Door {
  icon: IconMeaning;
  word: string;
  href: string;
  count?: number;
}

export interface HomeFacts {
  player: { name: string; portraitUrl: string | null; rank: number | null } | null;
  purse: Purse | null;
  signIn: (() => void) | null;
  news: HomeNews | null;
  invite: InviteFacts | null;
  isLinkUnknown: boolean;
  failure: PlaceFailure | null;
  play: { note: string | null; href?: string; press: () => void };
  doors: readonly Door[];
  settings: Door;
  profileHref: string;
  follow: (href: string) => void;
}

const PLATE_HEIGHT = 44;
const DOOR = { width: 116, height: 66 };
const BAR_MARGIN = 8;
const HEAD_GAP = 8;
const NEWS_LINES = 3;
const INVITE_WIDTH = 380;
const FOOT = 24;

const linkTo = (href: string, follow: HomeFacts["follow"], label?: string): UiElement => ({
  tag: "a",
  href,
  label,
  voice: "click",
  press: () => follow(href),
});

const nameplate = (
  { name, portraitUrl, rank }: NonNullable<HomeFacts["player"]>,
  facts: HomeFacts,
  placeOf: ((rank: number) => string) | null,
): UiBox =>
  plate(
    row(
      [
        portrait(portraitUrl, false, 40),
        column(
          [
            text(name, TYPE.strong, TONE.ink, { lines: 1, writtenByPlayer: true, shrink: true }),
            rank !== null && placeOf && text(placeOf(rank), TYPE.label, TONE.gold, { lines: 1 }),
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

const newsPlate = ({ icon, title, line, danger, action }: HomeNews): UiBox => {
  const words = column(
    [
      text(title, TYPE.strong, TONE.ink, { lines: NEWS_LINES }),
      line !== null && text(line, TYPE.label, TONE.muted, { lines: NEWS_LINES }),
    ],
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
        gap: 8,
        pad: [8, 10, 8, 12],
        align: "center",
        element: { tag: "section", label: title, attributes: { role: danger ? "alert" : "status" } },
      },
    ),
    { face: "strip", ...(danger && { edge: "bad", edgeWidth: 2 }) },
  );
};

const door = (
  { icon, word, href, count }: Door,
  follow: HomeFacts["follow"],
  width: number,
  size: number,
  type = TYPE.tab,
): UiBox => {
  const picture: UiNode = image(iconUrl(icon), size);
  const counted = count ? { ...badge({ word: String(count) }), offset: [size - 8, -4] as const } : null;
  const named = column([stack([picture, counted]), text(word, type, TONE.ink, { lines: 1 })], {
    gap: 2,
    align: "center",
  });
  return stack([named], {
    key: href,
    width,
    height: DOOR.height,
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
      shown.map((one) => door(one, follow, each, 32)),
      { width: wide, height: DOOR.height, justify: "center", element: { tag: "section", label: words.app.play } },
    ),
  );
};

const PLACE_LINES: readonly (((rank: number) => string) | null)[] = [words.launcherHome.place, formatOrdinal, null];

const nameplateWithin = (player: NonNullable<HomeFacts["player"]>, facts: HomeFacts, room: number): UiBox => {
  const plates = PLACE_LINES.map((placeOf) => nameplate(player, facts, placeOf));
  return plates.find((each) => sizeWithin(each, Infinity).width <= room) ?? plates.at(-1)!;
};

const headRow = (facts: HomeFacts, settings: UiNode | false, inside: number): UiBox => {
  const { player, signIn } = facts;
  const held = facts.purse && pursePlate(facts.purse, facts.follow);
  const room = inside - (held ? sizeWithin(held, inside).width + HEAD_GAP : 0);
  return row(
    [
      player && nameplateWithin(player, facts, room),
      signIn && button(words.app.signIn, signIn, { iconUrl: iconUrl("person") }),
      held,
      settings,
    ],
    { width: inside, gap: HEAD_GAP, justify: "between" },
  );
};

export const homeScreen = (facts: HomeFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { play } = facts;
  const edge = phone ? 12 : 20;
  const inside = width - edge * 2;
  const settings =
    phone && plate({ ...door(facts.settings, facts.follow, 68, 28, TYPE.label), height: 56 }, { face: "button" });
  const visitorSettings = !facts.player && settings;
  const head = headRow(facts, visitorSettings, inside);
  const news = facts.news && row([newsPlate(facts.news)], phone ? { grow: 1, shrink: true } : { width: 340 });
  const link = facts.isLinkUnknown
    ? unknownLinkNotice()
    : facts.invite && row([inviteCard(facts.invite, phone ? inside : INVITE_WIDTH)]);
  const under = row([news ?? column([], { grow: 1 }), facts.player && settings], { width: inside, gap: 8 });
  return stack(
    [
      shade(width, 120, "top", 0.45),
      stack([shade(width, phone ? 250 : 200, "foot", 0.7)], { width, height, align: "end", silent: true }),
      column([head, link, under, facts.failure && failurePlate(facts.failure)], {
        width,
        gap: 14,
        pad: [edge, edge, 0, edge],
      }),
      stack(
        [
          column(
            [
              bigButton({ word: words.app.play, note: play.note, href: play.href, press: play.press }, screen),
              facts.doors.length > 0 && doorBar(facts, screen),
            ],
            { gap: 16, align: "center" },
          ),
        ],
        {
          width,
          height,
          pad: [0, 0, facts.doors.length > 0 ? BAR_MARGIN : FOOT, 0],
          align: "end",
          justify: "center",
        },
      ),
    ],
    { width, height },
  );
};
