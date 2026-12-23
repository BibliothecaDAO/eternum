import { existsSync } from "node:fs";

import { orders, sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LAB_SCREENS } from "@/shell/lab/app-lab-fixtures";
import { seasonPlayerHome } from "@/shell/season";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { nonEmpty } from "@/testing/non-empty";
import { orderSign, SIGN_PICTURE } from "@/three/constants/kit-pictures";
import { VIEW_STYLE } from "@/three/ui/ui-kit";
import type { UiNode } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { NEXT_SEASON_PATH } from "../places-route";
import { type HomeHappenings, homeNewsOf, prizeLineOf } from "./home-news";
import { orderShown, preregistrationPlay } from "./home-play";
import { type HomeFacts, homeScreen } from "./home-screen";

const SIZES = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1440, height: 900, phone: false },
] as const;
const home = words.launcherHome;

let view: UiView;
let surface: HTMLElement;
const follow = vi.fn();
const claim = vi.fn();
const go = vi.fn();

const QUIET: HomeHappenings = { attack: null, prize: null, quest: null };
const QUEST = { objective: "Clear sites", progress: 3, target: 3, standing: "ready", claim } as const;
const FACTS: HomeFacts = {
  player: { name: "Maelis", portraitUrl: "/maelis.png", rank: 12 },
  order: null,
  purse: { lords: "320", fragments: "1.2k" },
  signIn: null,
  news: null,
  invite: null,
  isLinkUnknown: false,
  failure: null,
  play: {
    word: words.app.play,
    note: home.gameDay(sharedWords.gameModeNames.frontier, 12),
    href: "/islands",
    press: () => follow("/islands"),
  },
  doors: [
    { icon: "ship", word: home.games, href: "/islands" },
    { icon: "crown", word: words.desktopAppPlace.season, href: "/season" },
    { icon: "chat", word: words.chat.chat, href: "/chat", count: 3 },
    { icon: "realm-3", word: home.skins, href: "/cosmetics" },
    { icon: "shop", word: words.desktopAppPlace.shop, href: "/shop" },
  ],
  settings: { icon: "settings", word: words.profile.settings, href: "/profile#settings" },
  profileHref: "/profile",
  follow,
};

const stand = (facts: Partial<HomeFacts>, screen: (typeof SIZES)[number] = SIZES[1]) => {
  Object.assign(surface.style, { width: `${screen.width}px`, height: `${screen.height}px` });
  view.show(() => homeScreen({ ...FACTS, ...facts }, screen));
};
const links = () => [...surface.querySelectorAll("a")].map((link) => link.getAttribute("href"));
const press = (word: string) =>
  [...surface.querySelectorAll("button")].find((each) => each.textContent === word)!.click();

beforeEach(() => {
  giveTestPageAnInterfaceSurface();
  surface = document.createElement("div");
  document.body.append(surface);
  view = new UiView(surface, VIEW_STYLE);
});
afterEach(() => {
  view.dispose();
  surface.remove();
  vi.clearAllMocks();
});

const ATTACK = { kind: "guard-attacked", siteName: "Altar of the Traveller", go } as const;
const PRIZE = { seasonTitle: "Season 12", line: home.prize("12,400"), open: vi.fn() };
const NEWS: Record<string, HomeHappenings> = {
  "a quest ready": { ...QUIET, quest: QUEST },
  "a claim that failed": { ...QUIET, quest: { ...QUEST, standing: "failed" } },
  "a claim on its way": { ...QUIET, quest: { ...QUEST, standing: "claiming" } },
  "an attack": { ...QUIET, attack: ATTACK },
  "a prize": { ...QUIET, prize: PRIZE },
};

it.each(SIZES.flatMap((screen) => Object.entries(NEWS).map(([name, news]) => ({ ...screen, screen, name, news }))))(
  "shows every word whole at $width wide with $name",
  ({ screen, news }) => {
    const player = { ...FACTS.player!, rank: 1_240 };
    stand({ player, purse: { lords: "99.9K", fragments: "99.9K" }, news: homeNewsOf(news) }, screen);
    expect(surface.textContent).toContain("99.9K");
    expect(surface.textContent).toContain(player.name);
    expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
    expect(surface.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame).toBeUndefined();
  },
);

it("gives the whole line of the race where it fits, and less of it where it does not", () => {
  const player = { ...FACTS.player!, rank: 1_240 };
  stand({ player }, SIZES[2]);
  expect(surface.textContent).toContain(home.place(1_240));
  stand({ player, purse: { lords: "99.9K", fragments: "99.9K" } }, SIZES[0]);
  expect(surface.textContent).not.toContain(home.place(1_240));
});

it("opens the wallet from the LORDS a phone shows, and Settings from its own door", () => {
  stand({});
  expect(links()).toEqual(expect.arrayContaining(["/profile#wallet", "/islands"]));
  surface.querySelector<HTMLElement>(`a[aria-label="${words.profile.settings}"]`)!.click();
  expect(follow).toHaveBeenLastCalledWith("/profile#settings");
});

it("gives a visitor Sign in, with no purse, no place in the race and no news", () => {
  const signIn = vi.fn();
  stand({ player: null, purse: null, signIn });
  press(words.app.signIn);
  expect(signIn).toHaveBeenCalledOnce();
  expect(links()).not.toContain("/profile#wallet");
});

it("claims a finished quest from home, and cannot be pressed again while it is on its way", () => {
  stand({ news: homeNewsOf({ ...QUIET, quest: QUEST }) });
  press(words.dayBanner.claim);
  expect(claim).toHaveBeenCalledOnce();
  stand({ news: homeNewsOf({ ...QUIET, quest: { ...QUEST, standing: "claiming" } }) });
  press(words.dayBanner.claim);
  expect(claim).toHaveBeenCalledOnce();
});

it("offers the claim again when it could not be sent", () => {
  const news = homeNewsOf({ ...QUIET, quest: { ...QUEST, standing: "failed" } });
  expect(news).toMatchObject({
    title: home.claimFailed,
    line: null,
    action: { word: words.dayBanner.claim, busy: false },
  });
});

it("tells an attack before a prize, and a prize before the quest", () => {
  const attack = { kind: "guard-attacked", siteName: "Altar of the Traveller", go } as const;
  const prize = { seasonTitle: "Season 2", line: home.prize("240"), open: vi.fn() };
  expect(homeNewsOf({ attack, prize, quest: QUEST })).toMatchObject({
    title: sharedWords.alerts.settings["guard-attacked"],
    line: attack.siteName,
    danger: true,
  });
  expect(homeNewsOf({ attack: null, prize, quest: QUEST })?.line).toBe(prize.line);
  stand({ news: homeNewsOf({ attack, prize, quest: QUEST }) });
  press(home.go);
  expect(go).toHaveBeenCalledOnce();
});

it("names a prize's amount once paid, and says it is ready only when the player can act on it", () => {
  const season = { seasonTitle: "Season 2" };
  const paid = { ...season, status: "paid", lords: 240n * 10n ** 18n, wallet: "0x1", transactionUrl: null } as const;
  expect(prizeLineOf(paid)).toBe(home.prize("240"));
  expect(prizeLineOf({ ...season, status: "waiting", deadline: 9, secondsLeft: 9, urgent: true })).toBe(
    home.prizeReady,
  );
  expect(prizeLineOf({ ...season, status: "unposted", wallet: null })).toBe(home.prizeOnTheWay);
});

it("sends a player to pre-register before the season, then to the season they are pre-registered for", () => {
  const ahead = { season: 2, secondsLeft: 9.5 * 86_400 };
  const asked = preregistrationPlay({ ...ahead, isRegistered: false });
  stand({ play: { ...asked, press: () => follow(asked.href) } }, SIZES[0]);
  expect(asked).toEqual({
    word: words.preseason.register,
    note: words.preseason.seasonOpensIn(2, 9 * 86_400),
    href: NEXT_SEASON_PATH,
  });
  expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  surface.querySelector<HTMLElement>(`a[href="${NEXT_SEASON_PATH}"]`)!.click();
  expect(follow).toHaveBeenLastCalledWith(NEXT_SEASON_PATH);
  expect(preregistrationPlay({ ...ahead, isRegistered: true })).toMatchObject({
    word: words.seasonNamed(2),
    href: NEXT_SEASON_PATH,
  });
});

const picturesIn = (node: UiNode): string[] =>
  node.kind === "image" ? [node.url] : node.kind === "box" ? node.children.flatMap(picturesIn) : [];
const signsFor = (order: number | null) =>
  picturesIn(homeScreen({ ...FACTS, order }, SIZES[1])).filter((url) => url.startsWith("/images/kit/"));

it("sets the player's own Order on Play, whichever it is, and nothing for a player without one", () => {
  expect(signsFor(null)).toEqual([]);
  for (const { orderId } of nonEmpty(orders)) {
    const signs = [SIGN_PICTURE, orderSign(orderMeaning(orderId))];
    expect(signsFor(orderId)).toEqual(signs);
    expect(signs.map((url) => existsSync(`public${url}`))).toEqual([true, true]);
  }
});

it("shows the Order of the player's Realm once they play, and the one they chose until then", () => {
  const [playing] = LAB_SCREENS["season-running"].games;
  const own = seasonPlayerHome(playing).order!.orderId;
  const chosen = orders.find(({ orderId }) => orderId > 0 && orderId !== own)!.orderId;
  expect([orderShown(playing!, chosen), orderShown(null, chosen), orderShown(null, null)]).toEqual([own, chosen, null]);
});
