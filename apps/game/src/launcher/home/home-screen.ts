import { formatOrdinal } from "@bibliothecadao/types";

import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import { bigButton, button, iconButton, name, notice, shade, tabs } from "@/three/ui/ui-kit";
import { column, row, stack, type UiBox, type UiNode } from "@/three/ui/ui-node";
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

const DOOR_WIDTH = 116;
const BAR_MARGIN = 8;
const HEAD_GAP = 8;
const INVITE_WIDTH = 380;
const FOOT = 24;

const nameplate = (
  player: NonNullable<HomeFacts["player"]>,
  { profileHref, follow }: HomeFacts,
  placeOf: ((rank: number) => string) | null,
): UiBox =>
  name({
    name: player.name,
    portraitUrl: player.portraitUrl,
    size: "large",
    framed: true,
    line: player.rank !== null && placeOf ? placeOf(player.rank) : undefined,
    href: profileHref,
    press: () => follow(profileHref),
  });

const NEWS_WIDTH = 340;

const newsNotice = ({ icon, title, line, danger, action }: HomeNews): UiBox =>
  notice({
    tint: danger ? "bad" : "gold",
    urgent: danger,
    dense: true,
    iconUrl: iconUrl(icon),
    title,
    line: line ?? undefined,
    action: action && button(action.word, action.press, { kind: "primary", size: "small", busy: action.busy }),
  });

const doorBar = ({ doors, settings, follow }: HomeFacts, { width, phone }: PlaceScreen): UiBox => {
  const shown = phone ? doors : [...doors, settings];
  return {
    ...tabs({
      face: "doors",
      label: words.app.play,
      chosen: null,
      choose: follow,
      choices: shown.map(({ icon, word, href, count }) => ({
        key: href,
        label: word,
        href,
        iconUrl: iconUrl(icon),
        badge: count ? { word: String(count) } : undefined,
      })),
    }),
    width: phone ? width - BAR_MARGIN * 2 : shown.length * DOOR_WIDTH,
  };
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
  const { settings: way, follow } = facts;
  const settings = phone && iconButton(way.word, iconUrl(way.icon), () => follow(way.href));
  const visitorSettings = !facts.player && settings;
  const head = headRow(facts, visitorSettings, inside);
  const news = facts.news && {
    ...newsNotice(facts.news),
    ...(phone ? { grow: 1, shrink: true } : { width: NEWS_WIDTH }),
  };
  const link = facts.isLinkUnknown
    ? { ...unknownLinkNotice(), width: phone ? inside : NEWS_WIDTH }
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
