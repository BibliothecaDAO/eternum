import { formatOrdinal } from "@bibliothecadao/types";

import { orderSign } from "@/three/constants/kit-pictures";
import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import { bigButton, button, name, notice, shade, tabs } from "@/three/ui/ui-kit";
import { column, row, stack, type UiBox } from "@/three/ui/ui-node";
import { type IconMeaning, iconUrl, orderMeaning } from "@/ui/design-system/icon-meaning";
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
  order: number | null;
  purse: Purse | null;
  signIn: (() => void) | null;
  news: HomeNews | null;
  invite: InviteFacts | null;
  isLinkUnknown: boolean;
  failure: PlaceFailure | null;
  play: { word: string; note: string | null; href?: string; press: () => void };
  doors: readonly Door[];
  settings: Door;
  profileHref: string;
  follow: (href: string) => void;
}

const DOOR_WIDTH = 116;
export const SETTINGS_WIDTH = 92;
export const HOME_EDGE = { phone: 12, desktop: 20 } as const;
export const HOME_GAP = 14;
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
    asButton: true,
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
    action:
      action &&
      button(action.word, action.press, {
        kind: "primary",
        size: "small",
        busy: action.busy ? action.word : undefined,
      }),
  });

const doorsTo = (shown: readonly Door[], { follow }: HomeFacts): UiBox =>
  tabs({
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
  });

const doorBar = (facts: HomeFacts, { width, phone }: PlaceScreen): UiBox => {
  const shown = phone ? facts.doors : [...facts.doors, facts.settings];
  return { ...doorsTo(shown, facts), width: phone ? width - BAR_MARGIN * 2 : shown.length * DOOR_WIDTH };
};

const PLACE_LINES: readonly (((rank: number) => string) | null)[] = [words.launcherHome.place, formatOrdinal, null];

const nameplateWithin = (player: NonNullable<HomeFacts["player"]>, facts: HomeFacts, room: number): UiBox => {
  const plates = PLACE_LINES.map((placeOf) => nameplate(player, facts, placeOf));
  return plates.find((each) => sizeWithin(each, Infinity).width <= room) ?? plates.at(-1)!;
};

const headRow = (facts: HomeFacts, inside: number): UiBox => {
  const { player, signIn } = facts;
  const held = facts.purse && pursePlate(facts.purse, facts.follow);
  const room = inside - (held ? sizeWithin(held, inside).width + HEAD_GAP : 0);
  return row(
    [
      player && nameplateWithin(player, facts, room),
      signIn && button(words.app.signIn, signIn, { iconUrl: iconUrl("person") }),
      held,
    ],
    { width: inside, gap: HEAD_GAP, justify: "between" },
  );
};

export const homeScreen = (facts: HomeFacts, screen: PlaceScreen): UiBox => {
  const { width, height, phone } = screen;
  const { play, order } = facts;
  const signUrl = order === null ? undefined : orderSign(orderMeaning(order));
  const edge = HOME_EDGE[phone ? "phone" : "desktop"];
  const inside = width - edge * 2;
  const head = headRow(facts, inside);
  const news = facts.news && {
    ...newsNotice(facts.news),
    ...(phone ? { grow: 1, shrink: true } : { width: NEWS_WIDTH }),
  };
  const link = facts.isLinkUnknown
    ? { ...unknownLinkNotice(), width: phone ? inside : NEWS_WIDTH }
    : facts.invite && row([inviteCard(facts.invite, phone ? inside : INVITE_WIDTH)]);
  const settings = phone && { ...doorsTo([facts.settings], facts), width: SETTINGS_WIDTH };
  const under = row([news ?? column([], { grow: 1 }), settings], { width: inside, gap: 8, align: "start" });
  return stack(
    [
      shade(width, 120, "top", 0.45),
      stack([shade(width, phone ? 250 : 200, "foot", 0.7)], { width, height, align: "end", silent: true }),
      column([head, link, under, facts.failure && failurePlate(facts.failure)], {
        width,
        gap: HOME_GAP,
        pad: [edge, edge, 0, edge],
      }),
      stack(
        [
          column([bigButton({ ...play, signUrl }, screen), facts.doors.length > 0 && doorBar(facts, screen)], {
            gap: 16,
            align: "center",
          }),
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
