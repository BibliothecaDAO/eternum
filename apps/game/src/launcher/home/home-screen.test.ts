import { existsSync } from "node:fs";

import { formatOrdinal, orders, sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { LAB_SCREENS } from "@/shell/lab/app-lab-fixtures";
import { orderShown } from "@/shell/play/order-intent";
import { seasonPlayerHome } from "@/shell/season";
import { FRAGMENTS_PATH } from "@/shell/shop/fragments-route";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { nonEmpty } from "@/testing/non-empty";
import { orderSign, placePicture, SIGN_PICTURE } from "@/three/constants/kit-pictures";
import { appViewStyle } from "@/three/ui/ui-kit";
import type { UiNode } from "@/three/ui/ui-node";
import { UiView } from "@/three/ui/ui-view";
import { orderMeaning } from "@/ui/design-system/icon-meaning";
import { words } from "@/ui/design-system/kit/words";

import { NEXT_SEASON_PATH } from "../places-route";
import { type HomeHappenings, homeNewsOf, prizeLineOf } from "./home-news";
import { preregistrationPlay } from "./home-play";
import { type HomeFacts, homeScreen } from "./home-screen";

const SIZES = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1024, height: 768, phone: false },
  { width: 1440, height: 900, phone: false },
] as const;
const [, PHONE, , DESKTOP] = SIZES;
const home = words.launcherHome;

let view: UiView;
let surface: HTMLElement;
const follow = vi.fn();
const claim = vi.fn();
const go = vi.fn();

const QUIET: HomeHappenings = { attack: null, prize: null, quest: null };
const QUEST = { day: 12, objective: "Clear sites", progress: 3, target: 3, standing: "ready", claim } as const;
const DOORS = {
  skins: { iconUrl: placePicture("skins"), word: home.skins, href: "/cosmetics" },
  season: { iconUrl: placePicture("season"), word: words.desktopAppPlace.season, href: "/season" },
  shop: { iconUrl: placePicture("shop"), word: words.desktopAppPlace.shop, href: "/shop" },
  chat: { iconUrl: placePicture("chat"), word: words.chat.chat, href: "/chat", count: 3 },
};
const inRace = (rank: number) => ({ ...DOORS, season: { ...DOORS.season, line: formatOrdinal(rank) } });
const FACTS: HomeFacts = {
  player: { name: "Maelis", portraitUrl: "/maelis.png", tier: undefined },
  order: null,
  purse: { lords: "320", fragments: "1.2k" },
  signIn: null,
  news: null,
  invite: null,
  isLinkUnknown: false,
  failure: null,
  play: {
    word: words.app.play,
    note: null,
    href: "/islands",
    press: () => follow("/islands"),
  },
  doors: DOORS,
  settings: { iconUrl: placePicture("settings"), word: words.profile.settings, href: "/profile#settings" },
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
  view = new UiView(surface, appViewStyle());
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
    const player = FACTS.player!;
    stand(
      { doors: inRace(1_240), order: 1, purse: { lords: "99.9K", fragments: "99.9K" }, news: homeNewsOf(news) },
      screen,
    );
    expect(surface.textContent).toContain("99.9K");
    expect(surface.textContent).toContain(player.name);
    expect(surface.querySelectorAll("[data-cut-words]")).toHaveLength(0);
    expect(surface.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame).toBeUndefined();
  },
);

it.each(SIZES)("writes a ranked player's long name on one line at $width wide, whole on a computer", (screen) => {
  const name = "WilhelminaOfTheNorthernGates";
  const player = { ...FACTS.player!, name, tier: "legend" as const };
  const written = laidOutLines(homeScreen({ ...FACTS, player }, screen), screen.width).filter(({ lines }) =>
    lines[0]?.startsWith("Wilh"),
  );
  expect(written).toHaveLength(1);
  expect(written[0]!.lines).toHaveLength(1);
  expect(written[0]!.size).toBeGreaterThanOrEqual(12);
  if (!screen.phone) expect(written[0]!.lines).toEqual([name]);
});

it.each([360, 375, 384, 390])(
  "keeps fourteen letters of a ranked player's name whole beside their Fragments at %i wide",
  (width) => {
    const name = "MaelisOfNorths";
    const player = { ...FACTS.player!, name, tier: "legend" as const };
    const head = homeScreen({ ...FACTS, player, purse: { lords: "320", fragments: "1.2K" } }, { ...SIZES[0], width });
    expect(laidOutLines(head, width).filter(({ lines }) => lines[0]?.startsWith("Mael"))).toMatchObject([
      { lines: [name] },
    ]);
  },
);

it("says the player's place in the race under Season on a computer, and leaves it out on a phone", () => {
  const doors = inRace(1_240);
  const place = formatOrdinal(1_240).toUpperCase();
  stand({ doors }, DESKTOP);
  expect(surface.textContent).toContain(place);
  stand({ doors }, PHONE);
  expect(surface.textContent).not.toContain(place);
});

it("shows LORDS on a computer alone, and Fragments, their shop and Settings at every size", () => {
  for (const screen of nonEmpty(SIZES)) {
    stand({}, screen);
    expect(links().includes("/profile#wallet")).toBe(!screen.phone);
    const fragments = `${FACTS.purse!.fragments} ${sharedWords.fragments.other}, ${words.app.shop}`;
    surface.querySelector<HTMLElement>(`a[aria-label="${fragments}"]`)!.click();
    expect(follow).toHaveBeenLastCalledWith(FRAGMENTS_PATH);
    [...surface.querySelectorAll("a")].find((link) => link.getAttribute("href") === FACTS.settings.href)!.click();
    expect(follow).toHaveBeenLastCalledWith(FACTS.settings.href);
  }
});

it.each(SIZES)("opens every place from its own chevron at $width wide, and the Great Hall from the name", (screen) => {
  stand({}, screen);
  const pressed = [...Object.values(DOORS).map(({ href }) => href), FACTS.profileHref, "/islands"];
  for (const href of nonEmpty(pressed)) {
    surface.querySelector<HTMLElement>(`a[href="${href}"]`)!.click();
    expect(follow).toHaveBeenLastCalledWith(href);
  }
  expect(surface.querySelector(`a[href="/chat"]`)!.getAttribute("aria-label")).toBe(`${words.chat.chat}, 3`);
  expect(surface.querySelector(`a[href="/profile"]`)!.getAttribute("aria-label")).toBe(`Maelis, ${words.hall.title}`);
});

it("shows today's quest with its day on a computer while it runs, and on a phone only once it can be claimed", () => {
  const running = homeNewsOf({ ...QUIET, quest: { ...QUEST, progress: 1, standing: "running" } })!;
  expect(running.title).toBe(home.onDay(words.opening.titles.quest(), QUEST.day));
  stand({ news: running }, DESKTOP);
  expect(surface.textContent).toContain(running.title);
  stand({ news: running }, PHONE);
  expect(surface.textContent).not.toContain(running.title);
  const ready = homeNewsOf({ ...QUIET, quest: QUEST })!;
  stand({ news: ready }, PHONE);
  expect(surface.textContent).toContain(ready.title);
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
  const season = { seasonTitle: "Season 2", lords: 240n * 10n ** 18n };
  const paid = { ...season, status: "paid", wallet: "0x1", transactionUrl: null } as const;
  expect(prizeLineOf(paid)).toBe(home.prize("240"));
  expect(prizeLineOf({ ...season, status: "waiting", deadline: 9, secondsLeft: 9, urgent: true })).toBe(
    home.prizeReady,
  );
  expect(prizeLineOf({ seasonTitle: season.seasonTitle, status: "unposted", wallet: null })).toBe(home.prizeOnTheWay);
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
  expect(surface.querySelector<HTMLElement>("[data-over-frame]")?.dataset.overFrame).toBeUndefined();
  surface.querySelector<HTMLElement>(`a[href="${NEXT_SEASON_PATH}"]`)!.click();
  expect(follow).toHaveBeenLastCalledWith(NEXT_SEASON_PATH);
  expect(preregistrationPlay({ ...ahead, isRegistered: true })).toMatchObject({
    word: words.seasonNamed(2),
    href: NEXT_SEASON_PATH,
  });
});

const picturesIn = (node: UiNode): string[] =>
  node.kind === "image" ? [node.url] : node.kind === "box" ? node.children.flatMap(picturesIn) : [];
const KIT_SIGNS = new Set([SIGN_PICTURE, ...orders.map(({ orderId }) => orderSign(orderMeaning(orderId)))]);
const signsFor = (order: number | null) =>
  picturesIn(homeScreen({ ...FACTS, order }, SIZES[1])).filter((url) => KIT_SIGNS.has(url));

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
