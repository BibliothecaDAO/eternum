import { words } from "@/ui/design-system/kit/words";
import type { HomeIsles } from "@/three/launcher/home-isles";
import type { DayClock } from "@/ui/features/frontier/hud/day-clock";
import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import {
  bigButton,
  button,
  notice,
  courtArt,
  panel,
  placePicture,
  type PlaceDoor,
  TONE,
  TYPE,
} from "@/three/ui/ui-kit";
import { column, image, row, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";

import { inviteCard, unknownLinkNotice } from "../invite/invite-card";
import type { InviteFacts } from "../invite/invite-facts";
import { failurePlate, type PlaceFailure } from "../place-failure";
import {
  barFoot,
  type PlaceDoors,
  placeDoorsBar,
  placeHead,
  placeMeasures,
  placeShortcut,
  underHead,
} from "../place-frame";
import type { Purse } from "../use-purse";
import type { HomeNews } from "./home-news";

export interface HomeFacts extends Omit<PlaceDoors, "doors"> {
  clock?: DayClock;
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
  const middle = doors &&
    chat && { word: words.launcherVictory.home, leadsBack: true, press: () => follow(doors.chat.href) };
  const action = bigButton({ ...play, width: phone ? Math.min(240, width - 148) : 292 }, screen);
  const about = doors && placeShortcut(doors.about, follow, screen);
  const talk = doors && phone && placeShortcut(doors.chat, follow, screen);
  const shown =
    doors && middle
      ? placeDoorsBar({ ...facts, doors }, { middle }, screen)
      : row([about, action, talk || (about && row([], { width: about.width }))], {
          gap: 12,
          align: "center",
          element: { tag: "div", label: words.app.play, attributes: { role: "navigation" } },
        });
  return stack([shown], {
    width,
    height,
    pad: [0, 0, chat ? barFoot(phone) : FOOT_ALONE, 0],
    align: "end",
    justify: "center",
  });
};

const dayPennant = ({ day, secondsLeft }: DayClock, screen: PlaceScreen): UiBox | null => {
  if (day === undefined || secondsLeft === undefined) return null;
  const width = screen.phone ? 80 : 96;
  const height = screen.phone ? 90 : 108;
  const left = words.dayLeft(secondsLeft);
  return stack(
    [
      image(courtArt.PENNANT, width, { height }),
      column(
        [
          image(courtArt.SUN, screen.phone ? 20 : 26),
          text(words.dayName(day), TYPE.strong, TONE.ink, { lines: 1, shrink: true }),
          text(left.reading, TYPE.labelStrong, TONE.gold, { lines: 1, shrink: true }),
        ],
        {
          width,
          height,
          align: "center",
          justify: "center",
          pad: [0, 4, 16, 4],
          element: {
            tag: "span",
            label: [words.dayName(day), words.phraseText(left)].join(", "),
            attributes: { role: "timer" },
          },
        },
      ),
    ],
    { width, height, offset: [(screen.width - width) / 2, screen.phone ? underHead(true).top : 0] },
  );
};

const islandSigns = (
  { doors, follow, play }: HomeFacts,
  screen: PlaceScreen,
  position?: IslandPosition,
): UiChildren => {
  if (!doors || (screen.phone && doors.chat.isOpen)) return [];
  const { width, height, phone } = screen;
  const sign = (
    thing: keyof HomeIsles,
    door: Pick<PlaceDoor, "iconUrl" | "word" | "news" | "href"> | typeof gate,
    x: number,
    y: number,
  ) => {
    const { word, iconUrl } = door;
    const news = "news" in door && door.news;
    const href = "href" in door ? door.href : undefined;
    const above = thing === "castle" && !phone;
    const tile = panel({
      face: "button",
      edge: "gold",
      height: 44,
      align: "center",
      justify: "center",
      pad: [0, 12, 0, 12],
      label: [word, news].filter(Boolean).join(", "),
      href,
      press: href === undefined ? play.press : () => follow(href),
      voice: "tab",
      body: [
        row(
          [
            image(iconUrl, 20),
            text(word, TYPE.strong, TONE.ink, { lines: 1 }),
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
    return stack(
      [
        tile,
        image(above ? courtArt.PICKED : courtArt.POINTER, 16, {
          height: 8,
          offset: [size.width / 2 - 8, above ? size.height : -8],
        }),
      ],
      { key: thing, width: size.width, height: size.height, offset: [left, at] },
    );
  };
  const gate = { word: words.launcherHome.gates, iconUrl: placePicture("veil") };
  return [
    sign("spire", gate, 0.25, phone ? 0.42 : 0.45),
    sign("season", doors.season, 0.77, phone ? 0.42 : 0.43),
    sign("castle", doors.skins, 0.5, phone ? 0.64 : 0.28),
    sign("shop", doors.shop, phone ? 0.29 : 0.17, phone ? 0.78 : 0.81),
  ];
};

export const homeScreen = (facts: HomeFacts, screen: PlaceScreen, position?: IslandPosition): UiBox => {
  const under = underTheHead(facts, screen);
  return stack(
    [
      ...islandSigns(facts, screen, position),
      facts.clock && !under.some(Boolean) && dayPennant(facts.clock, screen),
      placeHead({ ways: facts, purse: facts.purse, under }, screen),
      atTheFoot(facts, screen),
    ],
    { width: screen.width, height: screen.height },
  );
};
