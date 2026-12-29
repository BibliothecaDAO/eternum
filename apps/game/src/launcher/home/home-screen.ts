import { sharedWords, type GameModeName } from "@bibliothecadao/types";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { HomeIsles } from "@/three/launcher/home-isles";
import type { ThingName } from "@/three/launcher/things";
import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import { bigButton, button, notice, courtArt, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";

import { inviteCard, unknownLinkNotice } from "../invite/invite-card";
import type { InviteFacts } from "../invite/invite-facts";
import { failurePlate, type PlaceFailure } from "../place-failure";
import {
  type PlaceDoors,
  placeDoorsBar,
  placeHead,
  placeMeasures,
  placeShortcut,
  placeShade,
  underHead,
} from "../place-frame";
import type { Purse } from "../use-purse";
import { thingDoorsOf } from "./thing-ways";
import type { HomeNews } from "./home-news";

export interface HomeFacts extends Omit<PlaceDoors, "doors"> {
  liveGames?: readonly GameModeName[];
  purse: Purse | null;
  news: HomeNews | null;
  invite: InviteFacts | null;
  isLinkUnknown: boolean;
  failure: PlaceFailure | null;
  play: { word: string; note: string | null; href?: string; press: () => void };
  doors: PlaceDoors["doors"] | null;
}

export type IslandPosition = (thing: keyof HomeIsles, screen: PlaceScreen) => readonly [number, number] | null;

const NEWS = { least: 250, most: 340, press: { phone: 96, desktop: 80 } } as const;
const INVITE_WIDTH = 380;
const FOOT_ALONE = 24;

const newsPlate = ({ iconUrl: pictureUrl, title, line, danger, action }: HomeNews, pressWidth: number): UiBox =>
  notice({
    face: "boxed",
    tint: danger ? "bad" : "gold",
    urgent: danger,
    dense: true,
    iconUrl: pictureUrl,
    title,
    line: line ?? undefined,
    action: action && {
      ...button(action.word, action.press, {
        kind: "primary",
        size: "small",
      }),
      width: pressWidth,
    },
  });

const desktopNews = (news: HomeNews): UiBox => {
  const plate = newsPlate(news, NEWS.press.desktop);
  const wanted = Math.ceil(sizeWithin(plate, Infinity).width);
  return { ...plate, width: Math.min(NEWS.most, Math.max(NEWS.least, wanted)) };
};

const linkCard = ({ isLinkUnknown, invite }: HomeFacts, width: number): UiBox | null => {
  if (isLinkUnknown) return { ...unknownLinkNotice(), width };
  return invite && row([inviteCard(invite, width)]);
};

const underTheHead = (facts: HomeFacts, { width, phone }: PlaceScreen): UiChildren => {
  const { news, failure } = facts;
  const inside = width - placeMeasures(phone).side * 2;
  const failed = failure && failurePlate(failure);
  if (phone) {
    const waits = news?.action && { ...newsPlate(news, NEWS.press.phone), width: inside };
    return [waits, linkCard(facts, inside), failed];
  }
  return [news && desktopNews(news), linkCard(facts, facts.isLinkUnknown ? NEWS.most : INVITE_WIDTH), failed];
};

const atTheFoot = (facts: HomeFacts, screen: PlaceScreen): UiBox => {
  const { doors, play, follow } = facts;
  const { width, height, phone } = screen;
  const chat = phone && doors?.chat.isOpen;
  const middle = doors && chat && { word: words.launcherVictory.home, press: () => follow(doors.chat.href) };
  const primary = facts.signIn && doors ? { word: words.app.signIn, press: facts.signIn } : play;
  const action = bigButton({ ...primary, width: phone ? Math.min(240, width - 148) : 292 }, screen);
  const talk = doors && !facts.signIn && phone && placeShortcut(doors.chat, follow, screen);
  const shown =
    doors && middle
      ? placeDoorsBar({ ...facts, doors }, { middle }, screen)
      : row([talk && row([], { width: talk.width }), action, talk], {
          gap: 12,
          align: "center",
          element: { tag: "div", label: primary.word, attributes: { role: "navigation" } },
        });
  return stack([shown], {
    width,
    height,
    pad: [0, 0, chat ? placeMeasures(phone).foot : FOOT_ALONE, 0],
    align: "end",
    justify: "center",
  });
};

const gamesPennant = (games: readonly GameModeName[], screen: PlaceScreen): UiBox => {
  const width = 114;
  const modes = [...new Set(games)].map((mode) => sharedWords.gameModeNames[mode]);
  const height = 117;
  const title = words.launcherHome.liveGames(games.length);
  return stack(
    [
      image(courtArt.PENNANT, width, { height }),
      column(
        [
          text(title, TYPE.labelStrong, TONE.gold, { lines: 1 }),
          ...modes.map((name) => text(name, TYPE.label, TONE.ink, { lines: 1 })),
        ],
        {
          width,
          height,
          align: "center",
          justify: "center",
          pad: [0, 0, 16, 0],
          element: { tag: "span", label: [title, ...modes].join(", "), attributes: { role: "status" } },
        },
      ),
    ],
    { width, height, offset: [(screen.width - width) / 2, screen.phone ? underHead(true).top : 0] },
  );
};

const islandSigns = (
  doors: NonNullable<ReturnType<typeof thingDoorsOf>>,
  screen: PlaceScreen,
  position?: IslandPosition,
  lit?: ThingName,
): UiChildren => {
  const { width, height, phone } = screen;
  const sign = (thing: keyof HomeIsles, x: number, y: number) => {
    const { word, iconUrl: picture, news, href, press } = doors[thing];
    const above = thing === "castle" && !phone;
    const tile = panel({
      face: "button",
      edge: press ? "gold" : undefined,
      chosen: lit === thing,
      attributes: { "data-island": thing },
      disabled: !press,
      tip: press || phone ? undefined : words.doorway.signInToPlay,
      height: 44,
      align: "center",
      justify: "center",
      pad: [0, 12, 0, 12],
      label: [word, news].filter(Boolean).join(", "),
      href,
      press,
      voice: "tab",
      body: [
        row(
          [
            image(press ? picture : iconUrl("lock"), 20),
            text(word, TYPE.strong, press ? TONE.ink : TONE.muted, { lines: 1 }),
            news && text(news, TYPE.labelStrong, TONE.gold, { lines: 1 }),
          ],
          { gap: 6, align: "center" },
        ),
      ],
    });
    const size = sizeWithin(tile, width);
    const anchor = position?.(thing, screen);
    const left = Math.max(4, Math.min(width - size.width - 4, (anchor?.[0] ?? x * width) - size.width / 2));
    const top = above && anchor ? anchor[1] - size.height - 12 : y * height;
    const at = Math.max(underHead(phone).top, Math.min(top, height - 160));
    return { ...tile, key: thing, offset: [left, at] as const };
  };
  return [
    sign("spire", 0.25, phone ? 0.42 : 0.45),
    sign("season", 0.77, phone ? 0.42 : 0.43),
    sign("castle", 0.5, phone ? 0.64 : 0.28),
    sign("shop", phone ? 0.29 : 0.17, phone ? 0.78 : 0.81),
  ];
};

export const homeScreen = (
  facts: HomeFacts,
  screen: PlaceScreen,
  position?: IslandPosition,
  doors = thingDoorsOf(facts),
  lit?: ThingName,
): UiBox => {
  const under = underTheHead(facts, screen);
  const about = facts.doors?.about;
  const corner =
    screen.phone &&
    facts.player &&
    about &&
    row([placeShortcut(about, facts.follow, screen)], {
      width: screen.width - 2 * placeMeasures(true).side,
      justify: "end",
    });
  return stack(
    [
      ...placeShade(screen),
      ...(doors && !(screen.phone && facts.doors?.chat.isOpen) ? islandSigns(doors, screen, position, lit) : []),
      facts.liveGames?.length && !under.some(Boolean) ? gamesPennant(facts.liveGames, screen) : null,
      placeHead(
        {
          ways: { ...facts, signIn: null },
          about: corner ? undefined : about,
          purse: facts.purse,
          under: [...under, corner],
        },
        screen,
      ),
      atTheFoot(facts, screen),
    ],
    { width: screen.width, height: screen.height },
  );
};
