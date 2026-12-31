import { iconUrl } from "@/ui/design-system/icon-meaning";
import { formatExact, formatPurse } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PROFILE_PATH } from "@/shell/profile/settings-route";

import { lordsTextOf } from "@/shell/value/ledger";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { nonEmpty } from "@/testing/non-empty";
import { stoodAt } from "@/testing/stood-at";
import type { PlaceScreen } from "@/three/launcher/place";
import { appViewStyle } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { chooseLanguage } from "@/language";
import { words } from "@/ui/design-system/kit/words";

import { NEXT_SEASON_PATH } from "../places-route";
import { launcherChatLeft, launcherChatTop } from "../windows/chat-frame";
import { type HomeHappenings, homeNewsOf } from "./home-news";
import { preregistrationPlay } from "./home-play";
import { type HomeFacts, homeScreen } from "./home-screen";

const SIZES = [
  { width: 360, height: 740, phone: true },
  { width: 390, height: 844, phone: true },
  { width: 1024, height: 768, phone: false },
  { width: 1440, height: 900, phone: false },
] as const;
const home = words.launcherHome;
const LORDS = 10n ** 18n;

let view: UiView;
let surface: HTMLElement;
const follow = vi.fn();
const go = vi.fn();

const QUIET: HomeHappenings = { attack: null };
const DOORS = {
  skins: { iconUrl: iconUrl("skins"), word: home.skins, href: "/cosmetics" },
  season: { iconUrl: iconUrl("crown"), word: words.app.season, href: "/season" },
  shop: { iconUrl: iconUrl("shop"), word: words.app.shop, href: "/shop" },
  chat: { iconUrl: iconUrl("chat"), word: words.chat.chat, href: "/chat", count: 3 },
};
const FACTS: HomeFacts = {
  player: { name: "Maelis", portraitUrl: "/maelis.png", tier: undefined },
  purse: { lords: 320n * LORDS, fragments: 1_250 },
  signIn: null,
  rank: null,
  news: null,
  invite: null,
  isLinkUnknown: false,
  failure: null,
  play: {
    word: words.app.play,
    note: null,
    href: "/play",
    press: () => follow("/play"),
  },
  doors: DOORS,
  about: { iconUrl: iconUrl("info"), word: home.about, href: "#about" },
  settings: { iconUrl: iconUrl("settings"), word: words.profile.settings, href: "/profile#settings" },
  inbox: { iconUrl: iconUrl("settings"), word: words.inbox.title, href: "#inbox", count: 2 },
  follow,
};

const stand = (facts: Partial<HomeFacts>, screen: PlaceScreen = SIZES[1]) => {
  Object.assign(surface.style, { width: `${screen.width}px`, height: `${screen.height}px` });
  view.show(() => homeScreen({ ...FACTS, ...facts }, screen));
};
const links = () => [...surface.querySelectorAll("a")].map((link) => link.getAttribute("href"));
const buttonsNamed = (word: string) =>
  [...surface.querySelectorAll("button")].filter((each) => each.textContent === word);
const press = (word: string) => buttonsNamed(word)[0].click();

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
const NEWS: Record<string, HomeHappenings> = {
  "an attack": { ...QUIET, attack: ATTACK },
  "nothing new": QUIET,
};

it.each(SIZES.flatMap((screen) => Object.entries(NEWS).map(([name, news]) => ({ ...screen, screen, name, news }))))(
  "shows every word whole at $width wide with $name",
  ({ screen, news }) => {
    const player = FACTS.player!;
    stand({ purse: { lords: 99_900n * LORDS, fragments: 99_900 }, news: homeNewsOf(news) }, screen);
    if (!screen.phone) expect(surface.textContent).toContain(formatExact(99_900));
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
    const head = homeScreen(
      { ...FACTS, player, purse: { lords: 320n * LORDS, fragments: 1_250 } },
      { ...SIZES[0], width },
    );
    expect(laidOutLines(head, width).filter(({ lines }) => lines[0]?.startsWith("Mael"))).toMatchObject([
      { lines: [name] },
    ]);
  },
);

it("shows Fragments everywhere and LORDS on a computer, and the inbox with its count and Settings at every size", () => {
  for (const screen of nonEmpty(SIZES)) {
    stand({}, screen);
    expect(surface.textContent?.includes(lordsTextOf(320n * LORDS))).toBe(!screen.phone);
    expect(surface.textContent).toContain(screen.phone ? formatPurse("1250") : formatExact(1250));
    surface.querySelector<HTMLElement>(`a[aria-label="${words.inbox.title}, 2"]`)!.click();
    expect(follow).toHaveBeenLastCalledWith(FACTS.inbox.href);
    [...surface.querySelectorAll("a")].find((link) => link.getAttribute("href") === FACTS.settings.href)!.click();
    expect(follow).toHaveBeenLastCalledWith(FACTS.settings.href);
  }
});

it.each(SIZES)("opens every place from its own tile at $width wide, and the Great Hall from the name", (screen) => {
  stand({}, screen);
  const { chat, ...always } = DOORS;
  const pressed = Object.values(always).map(({ href }) => href);
  expect(links().includes(chat.href)).toBe(screen.phone);
  for (const href of [...nonEmpty(pressed), FACTS.about.href, PROFILE_PATH, "/play"]) {
    surface.querySelector<HTMLElement>(`a[href="${href}"]`)!.click();
    expect(follow).toHaveBeenLastCalledWith(href);
  }
  if (screen.phone)
    expect(surface.querySelector(`a[href="/chat"]`)!.getAttribute("aria-label")).toBe(`${words.chat.chat}, 3`);
  expect(surface.querySelector(`a[href="/profile"]`)!.getAttribute("aria-label")).toBe(`Maelis, ${words.hall.title}`);
});

it.each(SIZES)("keeps island signs readable and opens Games at $width wide", (screen) => {
  view.show(() => homeScreen(FACTS, screen, (name) => [name === "shop" ? 0 : screen.width, 400]));
  const shores = nonEmpty([...surface.querySelectorAll<HTMLElement>('[data-island]:not([data-island="castle"])')]);
  expect(shores.map((sign) => stoodAt(sign).top)).toEqual([400, 400, 400]);
  press(home.games);
  expect(follow).toHaveBeenLastCalledWith("/play");
  expect(surface.querySelectorAll("[data-cut-words], [data-over-frame]")).toHaveLength(0);
});

it.each(SIZES)("places About after Settings on desktop and before Play on phones at $width wide", (screen) => {
  stand({}, screen);
  const shortcuts = links().filter((href) =>
    [FACTS.inbox.href, FACTS.settings.href, FACTS.about.href, FACTS.play.href].includes(href!),
  );
  expect(shortcuts).toEqual([FACTS.inbox.href, FACTS.settings.href, FACTS.about.href, FACTS.play.href]);
  const aboutAtFoot = surface.querySelector(`[role="navigation"] a[href="${FACTS.about.href}"]`);
  expect(aboutAtFoot !== null).toBe(screen.phone);
});
it("keeps the desktop shortcuts when a shared invitation replaces the islands", () => {
  stand({ doors: null, player: null, purse: null }, SIZES[2]);
  expect(links()).toEqual([FACTS.inbox.href, FACTS.settings.href, FACTS.about.href, FACTS.play.href]);
});

it.each(SIZES)("offers one Sign in and disables the islands for a visitor at $width wide", (screen) => {
  const signIn = vi.fn();
  stand({ player: null, purse: null, signIn }, screen);
  expect(surface.querySelectorAll("[data-island]:disabled")).toHaveLength(4);
  expect(surface.querySelectorAll('a[href="/play"]')).toHaveLength(0);
  expect(buttonsNamed(words.app.signIn)).toHaveLength(1);
  press(words.app.signIn);
  expect(signIn).toHaveBeenCalledOnce();
  expect(surface.textContent).not.toContain(formatExact(1_250));
});

it.each(SIZES)("keeps the islands locked and offers recovery while identity is unavailable at $width", (screen) => {
  const retry = vi.fn();
  stand({ player: null, purse: null, failure: { line: failureLine("identity"), retry } }, screen);
  expect(surface.querySelectorAll("[data-island]:disabled")).toHaveLength(4);
  expect(links()).not.toContain(FACTS.play.href);
  expect(links()).not.toContain(DOORS.chat.href);
  expect(buttonsNamed(words.app.signIn)).toHaveLength(0);
  press(words.tryAgain);
  expect(retry).toHaveBeenCalledOnce();
});

it("tells an attack on a held site, and leads to it", () => {
  stand({ news: homeNewsOf({ attack: ATTACK }) });
  expect(surface.textContent).toContain(ATTACK.siteName);
  press(home.go);
  expect(go).toHaveBeenCalledOnce();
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

it.each(SIZES.filter(({ phone }) => !phone))("keeps all four links clear of docked Chat at $width", (screen) => {
  stand({ doors: { ...DOORS, chat: { ...DOORS.chat, isOpen: true } } }, screen);
  const signs = [...surface.querySelectorAll<HTMLElement>("[data-island]")];
  expect(signs.map((sign) => sign.dataset.island)).toEqual(["spire", "season", "castle", "shop"]);
  for (const sign of nonEmpty(signs)) {
    const { right, foot } = stoodAt(sign);
    expect(right <= launcherChatLeft(screen) || foot <= launcherChatTop(screen, true)).toBe(true);
  }
  surface.querySelector<HTMLElement>('[data-island="season"]')!.click();
  expect(follow).toHaveBeenLastCalledWith(DOORS.season.href);
});

it.each(["fr", "de", "ru"] as const)("keeps %s settings inside the phone edge", async (language) => {
  await chooseLanguage(language);
  try {
    const settings = { ...FACTS.settings, word: words.profile.settings };
    stand({ player: null, purse: null, signIn: go, settings }, { width: 360, height: 591, phone: true });
    const link = surface.querySelector<HTMLElement>(`a[href="${settings.href}"]`)!;
    expect(stoodAt(link).right).toBeLessThanOrEqual(352);
    expect(link.textContent).toBe(settings.word);
    expect(link.querySelector("[data-cut-words]")).toBeNull();
  } finally {
    await chooseLanguage("en");
  }
});
