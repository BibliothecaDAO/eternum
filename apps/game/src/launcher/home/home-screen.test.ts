import { formatExact, formatPurse, sharedWords } from "@bibliothecadao/types";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PROFILE_PATH } from "@/shell/profile/settings-route";

import { lordsTextOf } from "@/shell/value/ledger";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { laidOutLines } from "@/testing/laid-out-lines";
import { nonEmpty } from "@/testing/non-empty";
import { placePicture } from "@/three/constants/kit-pictures";
import { appViewStyle } from "@/three/ui/ui-kit";
import { UiView } from "@/three/ui/ui-view";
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
const home = words.launcherHome;
const LORDS = 10n ** 18n;

let view: UiView;
let surface: HTMLElement;
const follow = vi.fn();
const go = vi.fn();

const QUIET: HomeHappenings = { attack: null, prize: null };
const DOORS = {
  skins: { iconUrl: placePicture("skins"), word: home.skins, href: "/cosmetics" },
  season: { iconUrl: placePicture("season"), word: words.desktopAppPlace.season, href: "/season" },
  shop: { iconUrl: placePicture("shop"), word: words.desktopAppPlace.shop, href: "/shop" },
  chat: { iconUrl: placePicture("chat"), word: words.chat.chat, href: "/chat", count: 3 },
  about: { iconUrl: placePicture("about"), word: home.about, href: "#about" },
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
    href: "/islands",
    press: () => follow("/islands"),
  },
  doors: DOORS,
  settings: { iconUrl: placePicture("settings"), word: words.profile.settings, href: "/profile#settings" },
  inbox: { iconUrl: placePicture("settings"), word: words.inbox.title, href: "#inbox", count: 2 },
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
  "an attack": { ...QUIET, attack: ATTACK },
  "a prize": { ...QUIET, prize: PRIZE },
};

it.each(SIZES.flatMap((screen) => Object.entries(NEWS).map(([name, news]) => ({ ...screen, screen, name, news }))))(
  "shows every word whole at $width wide with $name",
  ({ screen, news }) => {
    const player = FACTS.player!;
    stand({ purse: { lords: 99_900n * LORDS, fragments: 99_900 }, news: homeNewsOf(news) }, screen);
    expect(surface.textContent).toContain(screen.phone ? formatPurse("99900") : formatExact(99_900));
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

it("shows LORDS and Fragments on a computer alone, and the inbox with its count and Settings at every size", () => {
  for (const screen of nonEmpty(SIZES)) {
    stand({}, screen);
    expect(surface.textContent?.includes(lordsTextOf(320n * LORDS))).toBe(!screen.phone);
    expect(surface.textContent?.includes(formatExact(1_250))).toBe(!screen.phone);
    surface.querySelector<HTMLElement>(`a[aria-label="${words.inbox.title}, 2"]`)!.click();
    expect(follow).toHaveBeenLastCalledWith(FACTS.inbox.href);
    [...surface.querySelectorAll("a")].find((link) => link.getAttribute("href") === FACTS.settings.href)!.click();
    expect(follow).toHaveBeenLastCalledWith(FACTS.settings.href);
  }
});

it.each(SIZES)("opens every place from its own tile at $width wide, and the Great Hall from the name", (screen) => {
  stand({}, screen);
  const { chat, about, ...always } = DOORS;
  const last = screen.phone ? chat : about;
  const pressed = [...Object.values(always), last].map(({ href }) => href);
  expect(links().includes((screen.phone ? about : chat).href)).toBe(false);
  for (const href of [...nonEmpty(pressed), PROFILE_PATH, "/islands"]) {
    surface.querySelector<HTMLElement>(`a[href="${href}"]`)!.click();
    expect(follow).toHaveBeenLastCalledWith(href);
  }
  if (screen.phone)
    expect(surface.querySelector(`a[href="/chat"]`)!.getAttribute("aria-label")).toBe(`${words.chat.chat}, 3`);
  expect(surface.querySelector(`a[href="/profile"]`)!.getAttribute("aria-label")).toBe(`Maelis, ${words.hall.title}`);
});

it("gives a visitor Sign in, with no purse, no place in the race and no news", () => {
  const signIn = vi.fn();
  stand({ player: null, purse: null, signIn });
  press(words.app.signIn);
  expect(signIn).toHaveBeenCalledOnce();
  expect(surface.textContent).not.toContain(formatExact(1_250));
});

it("tells an attack before a prize", () => {
  const attack = { kind: "guard-attacked", siteName: "Altar of the Traveller", go } as const;
  const prize = { seasonTitle: "Season 2", line: home.prize("240"), open: vi.fn() };
  expect(homeNewsOf({ attack, prize })).toMatchObject({
    title: sharedWords.alerts.settings["guard-attacked"],
    line: attack.siteName,
    danger: true,
  });
  expect(homeNewsOf({ attack: null, prize })?.line).toBe(prize.line);
  stand({ news: homeNewsOf({ attack, prize }) });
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
