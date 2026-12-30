import { iconUrl } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import type { HomeIsles } from "@/three/launcher/home-isles";
import type { SignAnchor, ThingName } from "@/three/launcher/things";
import type { PlaceScreen } from "@/three/launcher/place";
import { sizeWithin } from "@/three/ui/ui-layout";
import { bigButton, button, notice, panel, TONE, TYPE } from "@/three/ui/ui-kit";
import { image, row, stack, text, type UiBox, type UiChildren } from "@/three/ui/ui-node";

import { launcherChatLeft, launcherChatTop } from "../windows/chat-frame";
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
  purse: Purse | null;
  news: HomeNews | null;
  invite: InviteFacts | null;
  isLinkUnknown: boolean;
  failure: PlaceFailure | null;
  play: { word: string; note: string | null; href?: string; press: () => void };
  doors: PlaceDoors["doors"] | null;
}

export type IslandPosition = (thing: keyof HomeIsles, screen: PlaceScreen) => SignAnchor | null;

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

const atTheFoot = (facts: HomeFacts, screen: PlaceScreen) => {
  const { doors, play, follow, player, signIn } = facts;
  const { width, height, phone } = screen;
  const chat = player && phone && doors?.chat.isOpen;
  const middle = doors && chat && { word: words.launcherVictory.home, press: () => follow(doors.chat.href) };
  const primary = player || !doors ? play : signIn && { word: words.app.signIn, press: signIn };
  const about = doors && phone && placeShortcut(facts.about, follow, screen);
  const talk = doors && player && phone && placeShortcut(doors.chat, follow, screen);
  const side = Math.max(about ? about.width! : 0, talk ? talk.width! : 0);
  const gap = 12;
  const room = width - 2 * (side + gap + placeMeasures(phone).side);
  const action = primary && bigButton({ ...primary, width: phone ? Math.min(240, room) : 292 }, screen);
  const shown =
    doors && middle
      ? placeDoorsBar({ ...facts, doors }, { middle }, screen)
      : row([about, action, talk || (about && row([], { width: about.width }))], {
          gap,
          align: "center",
          element: primary ? { tag: "div", label: primary.word, attributes: { role: "navigation" } } : undefined,
        });
  const inset = chat ? placeMeasures(phone).foot : FOOT_ALONE;
  return {
    top: height - inset - sizeWithin(shown, width).height,
    box: stack([shown], {
      width,
      height,
      pad: [0, 0, inset, 0],
      align: "end",
      justify: "center",
    }),
  };
};

const islandSigns = (
  doors: NonNullable<ReturnType<typeof thingDoorsOf>>,
  screen: PlaceScreen,
  footerTop: number,
  chatOpen: boolean,
  position?: IslandPosition,
  lit?: ThingName,
): UiChildren => {
  const { width, height, phone } = screen;
  const sign = (thing: keyof HomeIsles, x: number, y: number) => {
    const { word, iconUrl: picture, news, href, press } = doors[thing];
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
    const [cx, cy, edge] = anchor ?? [x * width, y * height];
    const beside = edge === "left" || edge === "right";
    const start = edge === "left" ? cx - size.width - 4 : edge === "right" ? cx + 4 : cx - size.width / 2;
    const top = edge === "above" ? cy - size.height - 12 : beside ? cy - size.height / 2 : cy;
    const at = Math.max(underHead(phone).top, Math.min(top, footerTop - size.height - 8));
    const right = chatOpen && at + size.height > launcherChatTop(screen, true) ? launcherChatLeft(screen) : width;
    const left = Math.max(4, Math.min(right - size.width - 4, start));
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
  underWindow = false,
): UiBox => {
  const foot = atTheFoot(facts, screen);
  return stack(
    [
      ...placeShade(screen),
      ...(doors && !(screen.phone && facts.doors?.chat.isOpen)
        ? islandSigns(doors, screen, foot.top, !!facts.doors?.chat.isOpen, position, lit)
        : []),
      placeHead(
        {
          ways: { ...facts, signIn: null },
          purse: facts.purse,
          under: underWindow ? [] : underTheHead(facts, screen),
        },
        screen,
      ),
      foot.box,
    ],
    { width: screen.width, height: screen.height },
  );
};
