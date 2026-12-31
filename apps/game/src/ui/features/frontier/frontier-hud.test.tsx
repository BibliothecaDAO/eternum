import { STORE_KINDS, isTroopStore } from "./stores";
import { chooseLanguage } from "@/language";
import { words } from "@/ui/design-system/kit/words";
import { drawsWhile } from "@/testing/draws";
import { SeasonOver } from "@/launcher/season/season-over";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { useMarkFrameOpen } from "@/ui/design-system/kit/open-frames";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { wire as wireFact } from "@/testing/frontier/facts";
import { sellingFragments } from "@/testing/frontier/fragments-fixture";
import { readExpeditionRules, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { raceGoal } from "@/lab/game/race-scenario";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";
import { LabGame } from "@/testing/frontier/lab-game";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { overrideSpectateIntent } from "@/utils/spectator-session";
import { stoodAt } from "@/testing/stood-at";
import { FrontierHud } from "@/ui/features/frontier/frontier-hud";
import { useOpeningStore } from "@/ui/features/frontier/opening/opening-store";
import { aspectChatRoom, aspects, BUILDINGS_CENTER, layerName } from "@bibliothecadao/types";
import {
  viewport,
  host,
  root,
  shownStore,
  shownIn,
  keepStore,
  remountRoot,
  renderHud,
  historySettles,
  hudPartsDrawn,
  SEASON_PAGE,
  playFrontierHud,
} from "@/testing/frontier/frontier-hud-page";

const wire = vi.hoisted(() => ({ made: 0, close: vi.fn() }));
vi.mock("@bibliothecadao/types", async (original) => {
  const types = await original<typeof import("@bibliothecadao/types")>();
  return {
    ...types,
    get LANGUAGE() {
      return types.LANGUAGE;
    },
    RealtimeClient: class {
      constructor() {
        wire.made += 1;
      }
      close = wire.close;
      setSeenRoom = vi.fn();
      setRooms = vi.fn();
      askRoomsAgain = vi.fn();
      reconnectNow = vi.fn();
    },
  };
});
const identity = vi.hoisted(() => ({
  status: "signed-in" as "signed-in" | "anonymous",
  session: { user: { id: "u1", realmsId: "", name: "uxplay", email: "uxplay@example.com", address: "0x7" } },
}));
const signIn = vi.hoisted(() => ({ request: (() => {}) as () => void }));
vi.mock("@realms-world/identity", async (original) => ({
  ...(await original<typeof import("@realms-world/identity")>()),
  fetchIdentityProfiles: async (_origin: string, accounts: string[]) =>
    Object.fromEntries(
      accounts.map((account) => [account, { name: account === "0x222" ? "Hope" : null, portrait: null }]),
    ),
}));
vi.mock("@/hooks/context/identity-session", async (original) => ({
  ...(await original<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: identity.status, session: identity.session }),
}));
vi.mock("@/shell/sign-in/connect", () => ({ useRequestSignIn: () => () => signIn.request() }));
playFrontierHud();

/** What the page shows of chat: whether the client is connected, and the unread count where the layout shows it. */
const chatReading = () => ({
  connected: useRealtimeChatStore.getState().client !== null,
  unread: host.querySelector(`[aria-label="${words.unreadChatMessages(3)}"]`)?.textContent,
});

const TEAM_ROOM = aspectChatRoom("0x1ab9", 1, aspects[0].id);
const teamRoomWith = (unreadCount: number) => ({
  zoneId: TEAM_ROOM,
  messages: [],
  unreadCount,
  hasMoreHistory: false,
  isFetchingHistory: false,
  pendingMessages: [],
});

it("keeps one chat connection and its unread count from desktop to phone and back, through the Frontier HUD", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  wire.made = 0;
  wire.close.mockClear();
  await renderHud();
  await act(async () => useRealtimeChatStore.setState({ worldZones: { [TEAM_ROOM]: teamRoomWith(3) } }));
  expect(chatReading()).toEqual({ connected: true, unread: "3" });

  await act(async () => viewport.set(390));
  expect(chatReading()).toEqual({ connected: true, unread: "3" });

  await act(async () => viewport.set(1440));
  expect(chatReading()).toEqual({ connected: true, unread: "3" });
  expect(wire.made).toBe(1);
  expect(wire.close).not.toHaveBeenCalled();
});

it.each([1440, 390])(
  "draws only what shows the time when the chain's clock moves a second, at %i px",
  async (width) => {
    const { useChainTimeStore } = await import("@/hooks/store/use-chain-time-store");
    viewport.set(width);
    window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
    await renderHud();
    const drawn = await drawsWhile(() =>
      act(async () => {
        setBlockTimestampSource(() => 351);
        useChainTimeStore.getState().setHeartbeat({ timestamp: 351_000 });
        useBlockTimestampStore.getState().tick();
      }),
    );
    expect(drawn.size).toBeGreaterThan(0);
    expect(hudPartsDrawn(drawn)).toEqual({ root: false, body: false });
  },
);

it.each([1440, 390])("watches no page-wide change, at %i px, before and after Research opens", async (width) => {
  const watched = vi.spyOn(MutationObserver.prototype, "observe");
  viewport.set(width);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  await openPlaceOf(width, wordTable.research);
  expect(document.querySelector('section[aria-label="Research"]')).not.toBeNull();
  const targets = watched.mock.calls.map(([target]) => target);
  watched.mockRestore();
  expect(targets).not.toContain(document.body);
});

const openRealmCard = async () => {
  if (host.querySelector('[data-place-key="menu"]')) await pressPlace(wordTable.menu);
  const stores = host.querySelector<HTMLButtonElement>("[data-frame-realm]")!;
  expect([...host.querySelectorAll<HTMLElement>("[data-store]")].map((node) => node.dataset.store)).toEqual([
    ...STORE_KINDS.filter((kind) => !isTroopStore(kind)),
    "fragments",
    ...STORE_KINDS.filter(isTroopStore),
  ]);
  await act(async () => stores.click());
};

const toggleChat = () =>
  act(async () => host.querySelector<HTMLButtonElement>('[data-chat-strip], [data-place-key="chat"]')!.click());
const chatPane = () => host.querySelector("[data-chat-pane]");

it.each([390, 820, 1440])("opens Chat directly and restores the army dock at %i px", async (width) => {
  viewport.set(width);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const armies = () => host.querySelector(`[role="navigation"][aria-label="${words.armies}"]`) !== null;
  expect(chatPane()).toBeNull();
  expect(armies()).toBe(true);
  await toggleChat();
  expect(armies()).toBe(width === 1440);
  expect(chatPane()).not.toBeNull();
  if (width === 1440) {
    const { left, right, top } = stoodAt(chatPane() as HTMLElement);
    expect([left, right, top]).toEqual([1004, 1424, 100]);
  }
  if (width === 390) {
    const day = host.querySelector<HTMLElement>(`[aria-label="${words.todayWord}"]`)!;
    expect(stoodAt(chatPane() as HTMLElement).top).toBeGreaterThan(stoodAt(day).foot);
  }
  expect(host.querySelector(`[aria-label="${words.events.feed}"]`)).toBeNull();
  await toggleChat();
  expect(chatPane()).toBeNull();
  expect(armies()).toBe(true);
});

it("keeps the desktop's places where they stand whichever panel opens beside them", async () => {
  viewport.set(1920);
  await renderHud();
  await act(async () =>
    shownStore.applyFacts([{ model: "RaceGoal", key: "0xa500", value: wireFact(raceGoal()) }] as never),
  );
  const places = () => [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Places"] button')];
  const standing = () => places().map(({ style }) => [style.left, style.top, style.width]);
  const atRest = standing();
  expect(atRest.length).toBeGreaterThan(0);
  const pages = { Research: 'section[aria-label="Research"]', Season: SEASON_PAGE };
  for (const [name, page] of Object.entries(pages)) {
    const place = places().find((button) => button.getAttribute("aria-label") === name)!;
    await act(async () => place.click());
    expect(host.querySelector(page), name).not.toBeNull();
    expect(standing()).toEqual(atRest);
  }
});

const sun = () => host.querySelector<HTMLButtonElement>(`button[aria-label="${words.todayWord}"]`)!;
const pressSun = () => act(async () => sun().click());

it.each([360, 390, 1440])(
  "opens Today from the day control at %i px, under the day pill on a desktop or under the phone's bar, the map uncovered",
  async (width) => {
    viewport.set(width);
    await renderHud();
    if (width < 1024) {
      await pressPlace(words.menu);
      expect(surfaceNamed(words.menu)).not.toBeNull();
      expect(menuRow(words.todayWord)).toBeNull();
      await pressPlace(words.menu);
    }
    await pressSun();
    const sheet = host.querySelector<HTMLElement>('section[aria-label="Today"]');
    expect(sheet).not.toBeNull();
    expect(host.querySelector("[data-frame-realm]")).not.toBeNull();
    expect(host.querySelector('[aria-label="Places"]')).not.toBeNull();
    expect(host.querySelector(".ui-sheet__backdrop")).toBeNull();
    if (width === 1440) await pressSun();
    else await act(async () => sheet!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
    expect(host.querySelector('section[aria-label="Today"]')).toBeNull();
  },
);

it.each([390, 1440])("opens and closes the Wheat store from its control at %i px", async (width) => {
  viewport.set(width);
  await renderHud();
  await openRealmCard();
  const scope = host.querySelector('section[aria-label="Realm"]')!;
  const control = scope.querySelector('[aria-label^="Wheat "]')?.closest("button");
  expect(control).toBeTruthy();
  expect(host.querySelector('section[aria-label="Wheat"]')).toBeNull();
  await act(async () => control!.click());
  expect(host.querySelector('section[aria-label="Wheat"]')).not.toBeNull();
  expect(host.querySelector('section[aria-label="Production"]')).toBeNull();
  await act(async () => control!.click());
  expect(host.querySelector('section[aria-label="Wheat"]')).toBeNull();
});

it("gives a phone Realm beside one layer menu under its pill, whose presses switch the scene and put a page away", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const pill = () => host.querySelector<HTMLButtonElement>("[data-place-pill]")!;
  const placeTab = async (word: string) => {
    if (pill().getAttribute("aria-expanded") === "false") await act(async () => pill().click());
    return document.querySelector<HTMLButtonElement>(`[data-surface-deep-switch] [role="tab"][aria-label="${word}"]`)!;
  };
  const placeShown = () => host.querySelector<HTMLElement>("[data-place-switch]")!.dataset.place;
  const realmButton = () => host.querySelector<HTMLButtonElement>('[data-place-switch] button[aria-label="Realm"]')!;
  expect(placeShown()).toBe("Surface");
  expect(document.querySelector("[data-surface-deep-switch]")).toBeNull();
  await act(async () => pill().click());
  expect(
    [...document.querySelectorAll('[data-surface-deep-switch] [role="tab"]')].map((tab) =>
      tab.getAttribute("aria-label"),
    ),
  ).toEqual(["Surface", "Veil", "Hollow", "Deep"]);
  await act(async () => realmButton().click());
  expect(window.location.pathname).toMatch(/\/hex$/);
  expect(document.querySelector("[data-surface-deep-switch]")).toBeNull();
  expect(placeShown()).toBe("Realm");
  expect(host.querySelector('section[aria-label="Realm"]')).toBeNull();
  await openRealmCard();
  expect(host.querySelector('section[aria-label="Realm"]')).not.toBeNull();
  const surface = await placeTab("Surface");
  await act(async () => surface.click());
  expect(window.location.pathname).toMatch(/\/map$/);
  expect(host.querySelector('section[aria-label="Realm"]')).toBeNull();
  await toggleChat();
  expect(chatPane()).not.toBeNull();
  await act(async () => realmButton().click());
  expect(window.location.pathname).toMatch(/\/hex$/);
  expect(chatPane()).toBeNull();
});

it("keeps the place the player stands in lit on a phone's bar while a page is open, and shuts its list on a change of view", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const shown = () => host.querySelector('[aria-label="Places"] [aria-current="page"]')?.getAttribute("aria-label");
  const standsAt = `${wordTable.mapView}, ${layerName(0)}`;
  expect(shown()).toBe(standsAt);
  await fromMenu(wordTable.research);
  expect(surfaceNamed(wordTable.research)).not.toBeNull();
  expect(shown()).toBe(standsAt);
  await pressSun();
  expect(sun().getAttribute("aria-expanded")).toBe("true");
  expect(shown()).toBe(standsAt);
});

it("keeps a computer's chat open under a page, whichever opens first, until the chat's own bar folds it", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const bar = () => host.querySelector<HTMLButtonElement>("[data-chat-strip]")!;
  const open = () => ({
    chat: host.querySelector("[data-chat-pane]") !== null,
    page: surfaceNamed("Research") !== null,
    bar: bar().getAttribute("aria-expanded"),
  });
  await pressPlace("Research");
  expect(open()).toEqual({ chat: false, page: true, bar: "false" });
  await act(async () => bar().click());
  expect(open()).toEqual({ chat: true, page: true, bar: "true" });
  await pressPlace("Research");
  expect(open()).toEqual({ chat: true, page: false, bar: "true" });
  await pressPlace("Research");
  expect(open()).toEqual({ chat: true, page: true, bar: "true" });
  await act(async () => bar().click());
  expect(open()).toEqual({ chat: false, page: true, bar: "false" });
});

it("closes a popover first and the page under it next, one Escape each", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const popovers = () => document.querySelectorAll("[data-surface-deep-switch]").length;
  await fromMenu("Season");
  expect(surfaceNamed(words.seasonBoard.phoneTitle)).not.toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());
  expect([popovers(), surfaceNamed(words.seasonBoard.phoneTitle) !== null]).toEqual([1, true]);
  const layer = document.querySelector<HTMLElement>("[data-surface-deep-switch]")!;
  await act(async () => layer.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect([popovers(), surfaceNamed(words.seasonBoard.phoneTitle) !== null]).toEqual([0, true]);
  await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(surfaceNamed(words.seasonBoard.phoneTitle)).toBeNull();
});

it("closes the open popover when the player goes from the map to the Realm", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const popovers = () => document.querySelectorAll("[data-surface-deep-switch]").length;
  await act(async () => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());
  expect(popovers()).toBe(1);
  await act(async () => {
    window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=1&row=1");
    window.dispatchEvent(new Event("urlChanged"));
  });
  expect(popovers()).toBe(0);
});

const pressPlace = (word: string) =>
  act(async () =>
    [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Places"] button')]
      .find((button) => button.getAttribute("aria-label") === word || button.textContent?.endsWith(word))!
      .click(),
  );
const surfaceNamed = (label: string) => document.querySelector<HTMLElement>(`section[aria-label="${label}"]`);
const menuRow = (word: string) => surfaceNamed("Menu")!.querySelector<HTMLElement>(`button[aria-label="${word}"]`)!;

it.each([
  [words.research, words.research],
  [words.seasonWord, words.seasonBoard.phoneTitle],
])("opens a phone's %s as a page, which its × closes", async (place, title) => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  await fromMenu(place);
  const page = surfaceNamed(title)!;
  expect(page.hasAttribute("data-kit-sheet")).toBe(true);
  await act(async () => page.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
  expect(surfaceNamed(title)).toBeNull();
});

it("opens the phone Menu with a close button and closes it with Escape or Menu", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const page = () => surfaceNamed("Menu");
  await pressPlace("Menu");
  expect(page()).not.toBeNull();
  expect(document.querySelector(".ui-sheet")).toBeNull();
  expect(page()!.querySelector(`button[aria-label="${words.close}"]`)).not.toBeNull();
  await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(page()).toBeNull();
  await pressPlace("Menu");
  await pressPlace("Menu");
  expect(page()).toBeNull();
});

const fromMenu = async (word: string) => {
  await pressPlace("Menu");
  await act(async () => menuRow(word).click());
};
const openPlaceOf = (width: number, word: string) => (width < 1024 ? fromMenu(word) : pressPlace(word));
it("opens a phone's Shop from the Menu as a page, which its × closes", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  await fromMenu(words.shop.title);
  expect(surfaceNamed("Menu")).toBeNull();
  const page = surfaceNamed(words.shop.title)!;
  expect(page.hasAttribute("data-shop-page")).toBe(true);
  await act(async () => page.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
  expect(surfaceNamed(words.shop.title)).toBeNull();
});

it.each(
  [1440, 820].flatMap((width) => (["shop", "research", "season", "day"] as const).map((key) => ({ width, key }))),
)("switches from Settings to $key at $width px", async ({ width, key }) => {
  viewport.set(width);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  await pressPlace(words.settingsWord);
  await shownIn(`section[aria-label="${words.settingsWord}"]`);
  if (key === "day") await pressSun();
  else await act(async () => host.querySelector<HTMLButtonElement>(`[data-place-key="${key}"]`)!.click());
  expect(surfaceNamed(words.settingsWord)).toBeNull();
  const target = {
    shop: "[data-shop-page]",
    research: `section[aria-label="${words.research}"]`,
    season: "[data-season-board]",
    day: "[data-today]",
  };
  expect(host.querySelector(target[key])).not.toBeNull();
});

it("keeps Guide and Leave game inside Settings on desktop", async ({ onTestFinished }) => {
  const height = window.innerHeight;
  window.innerHeight = 900;
  viewport.set(1440);
  onTestFinished(() => {
    window.innerHeight = height;
  });
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  expect(host.querySelector('[data-place-key="menu"]')).toBeNull();
  expect(host.querySelector('[data-place-key="leave"], [data-place-key="guide"]')).toBeNull();
  await pressPlace(wordTable.settingsWord);
  await vi.waitFor(() => expect(surfaceNamed(wordTable.settingsWord)).not.toBeNull());
  expect(surfaceNamed("Menu")).toBeNull();
  const offered = [...surfaceNamed(wordTable.settingsWord)!.querySelectorAll("button")].map(
    ({ textContent }) => textContent,
  );
  expect(offered).toContain(wordTable.settings.leaveGame);
  const settings = surfaceNamed(wordTable.settingsWord)!;
  const shortcuts = [...settings.querySelectorAll("button")].find(
    (button) => button.textContent === words.settings.shortcuts,
  )!;
  expect(stoodAt(shortcuts).foot).toBeLessThan(stoodAt(settings.querySelector("a")!).top);
  expect(surfaceNamed(wordTable.settingsWord)!.querySelector("a")?.textContent).toBe(words.profile.guide);
});

it("opens the launcher's Settings over the match from the Menu, with Leave game, and closes it", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  await fromMenu(wordTable.settingsWord);
  await vi.waitFor(() => expect(surfaceNamed(wordTable.settingsWord)).not.toBeNull());
  const settings = surfaceNamed(wordTable.settingsWord)!;
  expect(surfaceNamed("Menu")).toBeNull();
  const buttons = [...settings.querySelectorAll("button")];
  expect(buttons.map((button) => button.textContent)).toContain(wordTable.settings.leaveGame);
  await act(async () => buttons.find((button) => button.getAttribute("aria-label") === wordTable.close)!.click());
  expect(surfaceNamed(wordTable.settingsWord)).toBeNull();
});

it("routes the phone Realm panel through the one-panel state so it replaces Today and closes cleanly", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  expect(host.querySelector("[data-frame-realm]")).not.toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Today"]')!.click());
  expect(surfaceNamed("Today")).not.toBeNull();
  await openRealmCard();
  expect(surfaceNamed("Today")).toBeNull();
  expect(surfaceNamed("Realm")).not.toBeNull();
  expect(surfaceNamed(wordTable.menu)).toBeNull();
  await act(async () => surfaceNamed("Realm")!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
  expect(surfaceNamed("Realm")).toBeNull();
  expect(host.querySelector("[data-frame-realm]")).not.toBeNull();
});

const systemBack = async () => {
  window.history.back();
  await historySettles();
};
/** A phone's HUD in a game reached from another page, so a back that leaves the game lands there. */
const enterFromAnotherPage = async () => {
  viewport.set(390);
  window.history.replaceState({}, "", "/before-the-game");
  window.history.pushState({}, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
};

/** The open frame named `label`'s ×, pressed. */
const closeFrame = (label: string) =>
  act(async () => surfaceNamed(label)!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());

// Review, 30 October 2026: every page now keeps a history entry, so a page that replaces another in one press (Menu's
// Season) must take over its entry, or the next back lands on an entry no surface owns and does nothing.
it("closes the Season opened from Menu with system back, and the next back leaves the game", async () => {
  await enterFromAnotherPage();
  await fromMenu(words.seasonWord);
  expect(surfaceNamed(words.seasonBoard.phoneTitle)).not.toBeNull();
  await historySettles();
  await systemBack();
  expect([surfaceNamed(words.seasonBoard.phoneTitle), surfaceNamed(words.menu)]).toEqual([null, null]);
  expect(window.location.pathname).toBe("/g/0x1ab9/1/map");
  await systemBack();
  expect(window.location.pathname).toBe("/before-the-game");
});

it("keeps one entry while the places swap pages, and one back closes the last", async () => {
  await enterFromAnotherPage();
  await toggleChat();
  await fromMenu("Research");
  await pressPlace("Menu");
  await historySettles();
  expect(surfaceNamed("Menu")).not.toBeNull();
  await systemBack();
  expect([chatPane(), surfaceNamed("Research"), surfaceNamed("Menu")]).toEqual([null, null, null]);
  expect(window.location.pathname).toBe("/g/0x1ab9/1/map");
  await systemBack();
  expect(window.location.pathname).toBe("/before-the-game");
});

it("leaves no entry behind however often pages open and close", async () => {
  await enterFromAnotherPage();
  for (let round = 0; round < 2; round++) {
    await pressPlace("Menu");
    await pressPlace("Menu");
    await pressSun();
    await closeFrame("Today");
    await fromMenu("Season");
    await toggleChat();
    await toggleChat();
    await historySettles();
  }
  await systemBack();
  expect(window.location.pathname).toBe("/before-the-game");
});

it("tells a spectator on a phone that they are spectating, where a player's purse stands, as the desktop's top bar does", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  try {
    await chooseLanguage("fr");
    await renderHud();
    const spectatingChip = () =>
      [...host.querySelectorAll("button")].find(
        (button) => button.textContent === words.topBar.spectatingLine.replace(/[.。]$/u, ""),
      ) ?? null;
    expect(spectatingChip()).toBeNull();

    overrideSpectateIntent(true);
    await act(async () => useUIStore.setState({ isSpectating: true }));
    expect(spectatingChip()).not.toBeNull();
    expect(host.querySelector<HTMLButtonElement>("[data-realm-mark]")?.disabled).toBe(true);
    expect(
      [...host.querySelectorAll("button")].some((button) => button.textContent === words.launcherVictory.home),
    ).toBe(true);
  } finally {
    await chooseLanguage("en");
    overrideSpectateIntent(false);
    await act(async () => useUIStore.setState({ isSpectating: false }));
  }
});

/** The service worker's word to this window when a chat alert is pressed: what to open. */
const pressAlert = (kind: "mention" | "direct-message", target: string, tag: string) =>
  act(async () =>
    (navigator as unknown as { serviceWorker: EventTarget }).serviceWorker.dispatchEvent(
      new MessageEvent("message", { data: { type: "chat-alert-pressed", kind, target, tag } }),
    ),
  );
const chatField = `${wordTable.chat.message} ${wordTable.chat.globalRoom}`;
const chatOpen = () => document.querySelector(`[data-chat-pane] input[aria-label="${chatField}"]`) !== null;

it("opens chat on Global over the game when a mention's alert is pressed, the game left as it was, desktop and phone", async () => {
  Object.defineProperty(navigator, "serviceWorker", { value: new EventTarget(), configurable: true });
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  try {
    for (const width of [1440, 390]) {
      viewport.set(width);
      await renderHud();
      await act(async () => useRealtimeChatStore.getState().actions.showMessages());
      expect(chatOpen()).toBe(false);
      const places = host.querySelector('[aria-label="Places"]') !== null;
      await pressAlert("mention", "/chat", "mention:global");
      expect(chatOpen()).toBe(true);
      expect(useRealtimeChatStore.getState().view).toEqual({ kind: "room", zoneId: "world:global" });
      expect(host.querySelector('[aria-label="Places"]') !== null).toBe(places);
      act(() => root.unmount());
      remountRoot();
    }
  } finally {
    Reflect.deleteProperty(navigator, "serviceWorker");
  }
});

it("keeps Enter from opening Chat or sign-in while signed out", async () => {
  identity.status = "anonymous";
  const requested = vi.fn();
  signIn.request = requested;
  viewport.set(1440);
  try {
    await renderHud();
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })));
    expect([chatOpen(), document.querySelector("[data-chat-pane]")]).toEqual([false, null]);
    expect(requested).not.toHaveBeenCalled();
    expect(chatOpen()).toBe(false);
  } finally {
    identity.status = "signed-in";
    signIn.request = () => {};
  }
});

it.each([1440, 390])(
  "shows slots alongside the places on the map and only places in the Realm at %i px",
  async (width) => {
    viewport.set(width);
    window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
    await renderHud();
    const armies = () => host.querySelector('[role="navigation"][aria-label="Armies"]');
    expect(armies()).not.toBeNull();
    await act(async () => {
      window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=1&row=1");
      window.dispatchEvent(new Event("urlChanged"));
    });
    expect(armies()).toBeNull();
    expect(host.querySelector('[data-place-key="armies"]')).toBeNull();
    expect(host.querySelector("[data-frame-realm]")).not.toBeNull();
  },
);

const DeploySheetOpen = () => {
  useMarkFrameOpen(wordTable.deployWord);
  return null;
};

it.each([1440, 390])(
  "lights one open army slot while the lesson asks to deploy, and none after, at %i px",
  async (width) => {
    viewport.set(width);
    window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
    await renderHud();
    const openSlots = () => [
      ...host.querySelectorAll(`[aria-label="Armies"] button[aria-label="${wordTable.deployWord}"]`),
    ];
    const lit = () => openSlots().map((slot) => slot.hasAttribute("data-lit"));
    expect(openSlots().length).toBeGreaterThan(1);
    expect(lit()).not.toContain(true);
    await act(async () => useOpeningStore.setState({ showing: "deploy" }));
    expect(lit()).toEqual(openSlots().map((_, place) => place === 0));
    const deploySheet = createRoot(document.createElement("div"));
    await act(async () => deploySheet.render(<DeploySheetOpen />));
    expect(lit()).not.toContain(true);
    await act(async () => deploySheet.unmount());
    expect(lit()).toEqual(openSlots().map((_, place) => place === 0));
    await act(async () => useOpeningStore.setState({ showing: null }));
    expect(lit()).not.toContain(true);
  },
);

it("offers the four layers, the Realm a place beside them, from a computer's map menu", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  await act(async () => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());
  const views = [
    ...document.querySelectorAll(`[aria-label="${wordTable.mapView}"] :is([role="tab"], [aria-pressed])`),
  ].map((view) => view.getAttribute("aria-label"));
  expect(views).toEqual(["Surface", "Veil", "Hollow", "Deep"]);
  expect(host.querySelector(`[aria-label="Places"] button[aria-label="${wordTable.realm}"]`)).not.toBeNull();
});

it("puts away the phone hover when a Realm plot opens and restores it on close", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=1&row=1");
  await renderHud();
  const ui = useUIStore.getState();
  expect(ui.detailsOpen).toBe(false);
  try {
    await act(async () =>
      ui.setSelectedBuildingHex({ structureId: 7, innerCol: BUILDINGS_CENTER[0], innerRow: BUILDINGS_CENTER[1] }),
    );
    expect(document.querySelector("[data-castle-card]")).not.toBeNull();
    expect(useUIStore.getState().detailsOpen).toBe(true);
  } finally {
    await act(async () => ui.setSelectedBuildingHex(null));
  }
  expect(useUIStore.getState().detailsOpen).toBe(false);
});

it("opens nothing in the desktop rail as the player enters the Realm: Build waits for a plot pressed", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  const buildSheet = () => document.querySelector(`[data-kit-sheet][aria-label="${wordTable.build}"]`);
  try {
    await renderHud();
    expect(buildSheet()).toBeNull();
    await pressPlace(wordTable.realm);
    expect(window.location.pathname).toMatch(/\/hex$/);
    expect(buildSheet()).toBeNull();
    expect(useUIStore.getState().selectedBuildingHex).toBeNull();
  } finally {
    act(() => useUIStore.getState().setSelectedBuildingHex(null));
  }
});

it("opens Shop from the Realm card's Fragments at 1440 px once Fragments are held", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const owner = shownStore.require("Structure", { game_id: 1, entity_id: 7 }).owner;
  await act(async () =>
    shownStore.applyFacts([
      {
        model: "Fragments",
        key: "0xf99",
        value: { game_id: 1, account: String(owner), balance: "250" },
      },
    ] as never),
  );
  await openRealmCard();
  const fragmentsButton = host.querySelector<HTMLButtonElement>('button[aria-label="Fragments 250"]');
  expect(fragmentsButton).not.toBeNull();
  await act(async () => fragmentsButton!.click());
  expect(document.querySelector('[aria-label="Shop"]')).not.toBeNull();
});

it("displays held Fragments on the HUD realm card, not in the closed shop's head, when fragment spends are disabled, without unlocking spend actions", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await act(async () =>
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <LabGame
            mode="frontier"
            facts={(store) => {
              const owner = store.require("Structure", { game_id: 1, entity_id: 7 }).owner;
              return [
                ...sellingFragments(store, false),
                {
                  model: "Fragments",
                  key: "0xf99",
                  value: { game_id: 1, account: String(owner), balance: "15" },
                },
              ];
            }}
          >
            {(store) => {
              keepStore(store);
              return <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />;
            }}
          </LabGame>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );

  await openRealmCard();
  const fragmentsButton = host.querySelector<HTMLButtonElement>('button[data-store="fragments"]');
  expect(fragmentsButton).not.toBeNull();
  expect(fragmentsButton?.getAttribute("aria-label")).toBe(wordTable.shop.fragments(15));
  expect(fragmentsButton?.textContent).toContain("15");

  await act(async () => fragmentsButton!.click());
  const shop = document.querySelector("[data-kit-sheet][data-shop-page]")!;
  expect(shop.textContent).toContain(wordTable.fragmentsPage.closedLine);
  expect(shop.textContent).not.toContain(wordTable.shop.fragments(15));
  expect(shop.querySelector("[data-shop-seal], [data-shop-pack], [data-shop-supply]")).toBeNull();
});
