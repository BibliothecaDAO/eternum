import { drawsWhile } from "@/testing/draws";
import { SeasonOver } from "@/shell/season-tab/season-over";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { requireShard, type NativeFactStore, type NativeRows } from "@bibliothecadao/eternum/game-client";
import { sellingFragments } from "@/testing/frontier/fragments-fixture";
import type { HudSurface } from "@/ui/features/frontier/hud/frontier-nav";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { getStructureName, readExpeditionRules, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { rowsOf, wire as wireFact } from "@/testing/frontier/facts";
import { actionsScenario } from "@/lab/game/actions-scenario";
import { raceRules } from "@/lab/game/race-scenario";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";
import { LabGame } from "@/testing/frontier/lab-game";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { overrideSpectateIntent } from "@/utils/spectator-session";
import { FrontierHud } from "@/ui/features/frontier/frontier-hud";
import { aspects, BUILDINGS_CENTER, BuildingType, StructureType } from "@bibliothecadao/types";
import { acceptGameSyncStoryEvent, resetGameSyncStoryEvents } from "@/hooks/store/use-story-events-store";
import { buildingName } from "@/ui/features/frontier/build/building-names";
import {
  viewport,
  host,
  root,
  shownStore,
  keepStore,
  remountRoot,
  renderHud,
  historySettles,
  shownIn,
  hudPartsDrawn,
  wireRow,
  standing,
  SEASON_PAGE,
  playFrontierHud,
} from "@/testing/frontier/frontier-hud-page";

const wire = vi.hoisted(() => ({ made: 0, close: vi.fn() }));
vi.mock("@bibliothecadao/types", async (original) => ({
  ...(await original<typeof import("@bibliothecadao/types")>()),
  RealtimeClient: class {
    constructor() {
      wire.made += 1;
    }
    close = wire.close;
    setSeenRoom = vi.fn();
  },
}));
const identity = vi.hoisted(() => ({
  status: "signed-in" as "signed-in" | "signed-out",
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
const visiting = vi.hoisted(() => ({ visit: null as { player: string; structureId: number; opensOn: null } | null }));
vi.mock("@/sync/active-game-client", async (original) => ({
  ...(await original<typeof import("@/sync/active-game-client")>()),
  useRealmVisit: () => visiting.visit,
}));
vi.mock("@/ui/features/social", async () => ({
  ...(await import("@/ui/features/social/realtime-chat/hooks/use-realtime-chat")),
  RealtimeChatShell: () => <input aria-label="Message" />,
  RealtimeChatTabs: () => <div role="tablist" aria-label="Chat rooms" />,
  RealtimeChatBody: () => <input aria-label="Message" />,
  GameChatMap: ({ children }: { children: ReactNode }) => children,
}));

playFrontierHud();

/** What the page shows of chat: whether the client is connected, and the unread count where the layout shows it. */
const chatReading = () => ({
  connected: useRealtimeChatStore.getState().client !== null,
  unread:
    host.querySelector('[aria-label^="Unread chat messages"]')?.textContent ??
    [...host.querySelectorAll('nav[aria-label="Places"] button')]
      .find((button) => button.textContent?.includes("Chat"))
      ?.textContent?.replace("Chat", "") ??
    null,
});

it("keeps one chat connection and its unread count from desktop to phone and back, through the Frontier HUD", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  wire.made = 0;
  wire.close.mockClear();
  await renderHud();
  await act(async () => useRealtimeChatStore.setState({ unreadWorldTotal: 3 }));
  expect(chatReading()).toEqual({ connected: true, unread: "3" });

  await act(async () => viewport.set(390));
  expect(chatReading()).toEqual({ connected: true, unread: "3" });
  expect(
    host.querySelector('nav[aria-label="Places"] button[aria-label="Chat"] .frontier-tab__badge')?.textContent,
  ).toBe("3");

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

it("gives a phone the Feed from Menu, the desktop's own Feed as a page under the map, which its × closes", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  await act(async () =>
    shownStore.applyFacts([{ model: "RaceRules", key: "0xa500", value: wireFact(raceRules()) }] as never),
  );
  const page = () => document.querySelector('[data-page] section[aria-label="Feed"]');
  expect(page()).toBeNull();
  await fromMenu("Feed");
  expect(page()).not.toBeNull();
  const lenses = [...page()!.querySelectorAll('[aria-label="Show"] button')];
  expect(
    lenses.map((button) => [
      button.getAttribute("aria-label") ?? button.textContent,
      button.getAttribute("aria-pressed"),
    ]),
  ).toEqual([[wordTable.events.feedAll, "true"], ...aspects.map(({ name }) => [name, "false"])]);
  await act(async () => page()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
  expect(page()).toBeNull();
});

it("treats the desktop's Feed as any other panel: closed at start, opened from its place, replaced and closed as the others", async () => {
  // Owner, 30 October 2026: "the feed is opened by default … whereas it should be replaced by season, it works like that
  // for season and research already", "no special rules for feed please".
  viewport.set(1920);
  const { selectedBuildingHex } = useUIStore.getState();
  await renderHud();
  const panel = () => host.querySelector("[data-right-page]");
  const rail = () => host.querySelector("[data-frontier-rail]")!;
  const leftColumn = () => host.querySelector('aside[aria-label="Realm"]')!;
  const open = (name: string) => Boolean(panel()?.querySelector(`section[aria-label="${name}"]`));
  const place = (name: string) =>
    host.querySelector<HTMLButtonElement>(`nav[aria-label="Places"] button[aria-label="${name}"]`)!;
  const press = (name: string) => act(async () => place(name).click());
  try {
    expect(panel()).toBeNull();
    expect(place("Feed").getAttribute("aria-selected")).toBe("false");
    await press("Feed");
    expect([
      open("Feed"),
      rail().contains(panel()),
      leftColumn().contains(panel()),
      leftColumn().querySelector('[aria-label="Armies"]') !== null,
      place("Feed").getAttribute("aria-selected"),
    ]).toEqual([true, true, false, true, "true"]);
    await press("Season");
    expect([
      open("Feed"),
      open("Season"),
      host.querySelector("[data-wide-page]") === null,
      place("Feed").getAttribute("aria-selected"),
    ]).toEqual([false, true, true, "false"]);
    await press("Season");
    expect(panel()).toBeNull();
    await act(async () =>
      shownStore.applyFacts([
        { model: "RaceRules", key: "0xa500", value: wireFact(raceRules()) },
        { model: "HomeAspect", key: "0xa501", value: { game_id: 1, home: "7", aspect: 1 } },
      ] as never),
    );
    await press("Season");
    expect(host.querySelector(`[data-frontier-rail][data-wide="true"] [data-wide-page] ${SEASON_PAGE}`)).not.toBeNull();
    expect(leftColumn().querySelector('[aria-label="Armies"]')).not.toBeNull();
    await press("Season");
    expect(panel()).toBeNull();
    expect(host.querySelector("[data-wide-page]")).toBeNull();
    await press("Feed");
    await press("Feed");
    expect(open("Feed")).toBe(false);
    await press("Feed");
    await act(async () => panel()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
    expect(panel()).toBeNull();
    await press("Feed");
    await historySettles();
    window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=1&row=1");
    await act(async () =>
      useUIStore.setState({
        selectedBuildingHex: { structureId: 7, innerCol: BUILDINGS_CENTER[0] + 1, innerRow: BUILDINGS_CENTER[1] },
      }),
    );
    expect([
      open("Feed"),
      host.querySelector('[data-rail-panel] section[aria-label="Build"]') !== null,
      host.querySelector('section[aria-label="Realm"]') !== null,
      place("Feed").getAttribute("aria-selected"),
    ]).toEqual([false, true, true, "false"]);
    await press("Research");
    expect(
      host.querySelector('[data-frontier-rail][data-wide="true"] [data-wide-page] section[aria-label="Research"]'),
    ).not.toBeNull();
    await press("Research");
    expect(host.querySelector("[data-wide-page]")).toBeNull();
  } finally {
    await act(async () => useUIStore.setState({ selectedBuildingHex }));
  }
});

it("keeps desktop top-bar commands fixed outside the rail without squeezing tabs when wide panels or spectator chips show", async () => {
  viewport.set(1920);
  await renderHud();
  await act(async () =>
    shownStore.applyFacts([{ model: "RaceRules", key: "0xa500", value: wireFact(raceRules()) }] as never),
  );

  const topBar = host.querySelector<HTMLElement>(".frontier-top-bar")!;
  const commands = host.querySelector<HTMLElement>(".frontier-commands")!;
  const crown = host.querySelector<HTMLElement>(".frontier-crown")!;
  const rail = host.querySelector<HTMLElement>("[data-frontier-rail]")!;
  expect(topBar).not.toBeNull();
  expect(commands).not.toBeNull();
  expect(crown).not.toBeNull();
  expect(topBar.closest("[data-frontier-rail]")).toBeNull();
  expect(commands.closest("[data-frontier-rail]")).toBeNull();
  expect(crown.closest("[data-frontier-rail]")).toBeNull();
  expect(commands.parentElement).toBe(topBar);
  expect(crown.parentElement).toBe(topBar);

  const readTopBarPosition = () => {
    const style = window.getComputedStyle(topBar);
    return { position: style.position, top: style.top, left: style.left, right: style.right, height: style.height };
  };
  const readRailLayout = () => {
    const style = window.getComputedStyle(rail);
    return { top: style.top, left: style.left, right: style.right, maxWidth: style.maxWidth, width: style.width };
  };

  const baselineTopBar = readTopBarPosition();
  expect(baselineTopBar.position).toBe("fixed");
  for (const tab of host.querySelectorAll<HTMLElement>(".frontier-commands .frontier-place")) {
    expect(window.getComputedStyle(tab).flexShrink).toBe("0");
  }

  const pressPlace = (name: string) =>
    act(async () =>
      host.querySelector<HTMLButtonElement>(`nav[aria-label="Places"] button[aria-label="${name}"]`)!.click(),
    );

  await pressPlace("Research");
  expect(rail.getAttribute("data-wide")).toBe("true");
  expect(host.querySelector("[data-frontier-rail] [data-wide-page]")).not.toBeNull();
  const researchRailLayout = readRailLayout();
  expect(readTopBarPosition()).toEqual(baselineTopBar);
  expect(commands.closest("[data-frontier-rail]")).toBeNull();

  await pressPlace("Season");
  expect(rail.getAttribute("data-wide")).toBe("true");
  expect(host.querySelector(`[data-frontier-rail] [data-wide-page] ${SEASON_PAGE}`)).not.toBeNull();
  expect(readRailLayout()).toEqual(researchRailLayout);
  expect(readTopBarPosition()).toEqual(baselineTopBar);
  expect(commands.closest("[data-frontier-rail]")).toBeNull();

  await pressPlace("Feed");
  expect(rail.getAttribute("data-wide")).toBeNull();
  expect(readTopBarPosition()).toEqual(baselineTopBar);
  expect(commands.closest("[data-frontier-rail]")).toBeNull();

  await pressPlace("Settings");
  expect(host.querySelector('[data-rail-panel] section[aria-label="Settings"]')).not.toBeNull();
  expect(readTopBarPosition()).toEqual(baselineTopBar);
  expect(commands.closest("[data-frontier-rail]")).toBeNull();

  await act(async () => host.querySelector<HTMLButtonElement>('.frontier-crown button[aria-label="Today"]')!.click());
  expect(host.querySelector('section[aria-label="Today"]')).not.toBeNull();
  expect(readTopBarPosition()).toEqual(baselineTopBar);
  expect(commands.closest("[data-frontier-rail]")).toBeNull();
});

it("keeps a refused order in sight on a desktop, over the feed and over a panel the rail holds", async () => {
  const { toast } = await import("@/ui/features/event-feed/notify");
  const { useEventFeedStore } = await import("@/ui/features/event-feed/event-feed-store");
  viewport.set(1920);
  await renderHud();
  const notices = () => host.querySelector('[data-announcements] [role="status"]');
  try {
    await act(async () => toast.error(wordTable.attackRefusal["insufficient-stamina"]));
    expect(notices()?.closest("[data-frontier-rail]")).toBeNull();
    const feed = host.querySelector<HTMLButtonElement>('nav[aria-label="Places"] button[aria-label="Feed"]')!;
    await act(async () => feed.click());
    expect(host.querySelector('[data-frontier-rail] [data-right-page] section[aria-label="Feed"]')).not.toBeNull();
    expect(notices()?.textContent).toContain(wordTable.attackRefusal["insufficient-stamina"]);
    const season = host.querySelector<HTMLButtonElement>('nav[aria-label="Places"] button[aria-label="Season"]')!;
    await act(async () => season.click());
    expect(host.querySelector('[data-frontier-rail] [data-right-page] section[aria-label="Season"]')).not.toBeNull();
    expect(notices()?.textContent).toContain(wordTable.attackRefusal["insufficient-stamina"]);
    await act(async () =>
      shownStore.applyFacts([{ model: "RaceRules", key: "0xa500", value: wireFact(raceRules()) }] as never),
    );
    expect(host.querySelector(`[data-frontier-rail] [data-wide-page] ${SEASON_PAGE}`)).not.toBeNull();
    expect(notices()?.textContent).toContain(wordTable.attackRefusal["insufficient-stamina"]);
  } finally {
    useEventFeedStore.getState().dismiss();
  }
});

it("tells a phone's player a refused order in words, as the desktop does", async () => {
  const { toast } = await import("@/ui/features/event-feed/notify");
  const { useEventFeedStore } = await import("@/ui/features/event-feed/event-feed-store");
  viewport.set(390);
  await renderHud();
  try {
    expect(host.textContent).not.toContain(wordTable.attackRefusal["insufficient-stamina"]);
    await act(async () => toast.error(wordTable.attackRefusal["insufficient-stamina"]));
    expect(host.textContent).toContain(wordTable.attackRefusal["insufficient-stamina"]);
  } finally {
    useEventFeedStore.getState().dismiss();
  }
});

it.each([390, 1920])("shows one notice at a time at %ipx, the newest, the older kept for the Feed", async (width) => {
  const { toast } = await import("@/ui/features/event-feed/notify");
  const { useEventFeedStore } = await import("@/ui/features/event-feed/event-feed-store");
  viewport.set(width);
  await renderHud();
  const notices = () => host.querySelector('[data-announcements] [role="status"]')?.getAttribute("aria-label");
  const [older, newer] = Object.values(wordTable.attackRefusal);
  try {
    await act(async () => toast.error(older));
    await act(async () => toast.error(newer));
    expect(notices()).toBe(newer);
    expect(
      useEventFeedStore
        .getState()
        .notices.map((notice) => notice.title)
        .slice(0, 2),
    ).toEqual([newer, older]);
  } finally {
    useEventFeedStore.getState().dismiss();
  }
});

it.each([390, 1440])(
  "opens Today from the day control at %i px, under the day pill on a desktop or under the phone's bar, the map uncovered",
  async (width) => {
    viewport.set(width);
    await renderHud();
    const day = host.querySelector<HTMLButtonElement>('button[aria-label="Today"]');
    expect(day).not.toBeNull();
    await act(async () => day!.click());
    const sheet = host.querySelector<HTMLElement>('section[aria-label="Today"]');
    expect(sheet).not.toBeNull();
    expect(sheet!.closest(".frontier-day-wrap") !== null).toBe(width >= 1024);
    expect(sheet!.closest(".frontier-phone-today") !== null).toBe(width < 1024);
    expect(host.querySelector('section[aria-label="Realm"]') !== null).toBe(width >= 1024);
    expect(host.querySelector('nav[aria-label="Places"]')).not.toBeNull();
    expect(host.querySelector(".ui-sheet__backdrop")).toBeNull();
    await act(async () => sheet!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
    expect(host.querySelector('section[aria-label="Today"]')).toBeNull();
  },
);

it.each([390, 1440])("opens and closes the Wheat store from its control at %i px", async (width) => {
  viewport.set(width);
  await renderHud();
  if (width < 1024)
    await act(async () => host.querySelector<HTMLButtonElement>(".frontier-bar button.frontier-stock-chips")!.click());
  const scope = width < 1024 ? host.querySelector(".frontier-realm-card")! : host;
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
  await act(async () => host.querySelector<HTMLButtonElement>(".frontier-bar button.frontier-stock-chips")!.click());
  expect(host.querySelector('section[aria-label="Realm"]')).not.toBeNull();
  const surface = await placeTab("Surface");
  await act(async () => surface.click());
  expect(window.location.pathname).toMatch(/\/map$/);
  expect(host.querySelector('section[aria-label="Realm"]')).toBeNull();
  await fromMenu("Feed");
  expect(surfaceNamed("Feed")).not.toBeNull();
  await act(async () => realmButton().click());
  expect(window.location.pathname).toMatch(/\/hex$/);
  expect(surfaceNamed("Feed")).toBeNull();
});

it("lays a phone's 5 tabs (Realm, Surface, Research, Season, Chat) at the bottom and places Menu separately top-right", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const tabs = () =>
    [...host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Places"] button')].map((button) => [
      button.getAttribute("aria-label"),
      button.getAttribute("aria-current"),
    ]);
  const menuButton = () => host.querySelector<HTMLButtonElement>(".frontier-bar > button[data-hud-menu]")!;
  expect(tabs()).toEqual([
    ["Realm", null],
    ["Map view, Surface", "page"],
    ["Research", null],
    ["Season", null],
    ["Chat", null],
  ]);
  expect(menuButton().getAttribute("aria-label")).toBe("Menu");
  expect(menuButton().getAttribute("aria-current")).toBeNull();
  await pressPlace("Research");
  expect(surfaceNamed("Research")).not.toBeNull();
  expect(tabs()[2]).toEqual(["Research", "page"]);
  await pressPlace("Research");
  expect(surfaceNamed("Research")).toBeNull();
  await fromMenu("Today");
  expect(menuButton().getAttribute("aria-current")).toBeNull();
  expect(host.querySelector('[data-medallion][aria-label="Today"]')?.getAttribute("aria-expanded")).toBe("true");
  await fromMenu(wordTable.settingsWord);
  expect(menuButton().getAttribute("aria-current")).toBe("page");
});

it("closes a popover first and the page under it next, one Escape each", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const popovers = () => document.querySelectorAll("[data-hud-popover]").length;
  await pressPlace("Season");
  expect(surfaceNamed("Season")).not.toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());
  expect([popovers(), surfaceNamed("Season") !== null]).toEqual([1, true]);
  const layer = document.querySelector<HTMLElement>("[data-hud-popover]")!;
  await act(async () => layer.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect([popovers(), surfaceNamed("Season") !== null]).toEqual([0, true]);
  await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(surfaceNamed("Season")).toBeNull();
});

it("closes the open popover when the player goes from the map to the Realm", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const popovers = () => document.querySelectorAll("[data-hud-popover]").length;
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
    [...host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Places"] button, [data-hud-menu]')]
      .find((button) => button.getAttribute("aria-label") === word || button.textContent?.endsWith(word))!
      .click(),
  );
const surfaceNamed = (label: string) => document.querySelector<HTMLElement>(`section[aria-label="${label}"]`);
const menuRow = (word: string) =>
  [...surfaceNamed("Menu")!.querySelectorAll<HTMLElement>(".menu-tile")].find(
    (row) => row.getAttribute("aria-label") === word || row.textContent?.startsWith(word),
  )!;

it("opens a phone's Menu as a page in the one frame, which its ×, Escape and Menu close", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const page = () => document.querySelector('[data-page] section[data-kit-frame][aria-label="Menu"]');
  await pressPlace("Menu");
  expect(page()).not.toBeNull();
  expect(document.querySelector(".ui-sheet")).toBeNull();
  await act(async () => page()!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
  expect(page()).toBeNull();
  await pressPlace("Menu");
  await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(page()).toBeNull();
  await pressPlace("Menu");
  await pressPlace("Menu");
  expect(page()).toBeNull();
});

it.each([
  ["Feed", "Feed"],
  ["Today", "Today"],
  ["Settings", "Settings"],
])(
  "opens %s from a phone's Menu whichever part of its tile is tapped: its painting or its word",
  async (row, opens) => {
    viewport.set(390);
    window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
    try {
      await renderHud();
      const parts = {
        icon: (tile: HTMLElement) => tile.querySelector("[data-icon]")!,
        words: (tile: HTMLElement) => tile.querySelector(".menu-tile__label")!,
      };
      const opened: Record<string, boolean> = {};
      for (const [part, of] of Object.entries(parts)) {
        if (!surfaceNamed("Menu")) await pressPlace("Menu");
        const target = of(menuRow(row));
        await act(async () => target.dispatchEvent(new MouseEvent("click", { bubbles: true })));
        opened[part] = surfaceNamed(opens) !== null && surfaceNamed("Menu") === null;
        await act(async () =>
          surfaceNamed(opens)?.querySelector<HTMLButtonElement>('button[aria-label="Close"]')?.click(),
        );
      }
      expect(opened).toEqual({ icon: true, words: true });
    } finally {
      await historySettles();
    }
  },
);

const fromMenu = async (word: string) => {
  await pressPlace("Menu");
  await act(async () => menuRow(word).click());
};

const PHONE_SURFACES = {
  research: { label: "Research", open: () => pressPlace("Research") },
  feed: { label: "Feed", open: () => fromMenu("Feed") },
  chat: { label: "Chat", open: () => pressPlace("Chat") },
  menu: { label: "Menu", open: () => pressPlace("Menu") },
  today: { label: "Today", open: () => fromMenu("Today") },
  season: { label: "Season", open: () => pressPlace("Season") },
  settings: { label: "Settings", open: () => fromMenu("Settings") },
  shop: { label: "Shop", open: () => fromMenu("Shop") },
} satisfies Record<
  Exclude<HudSurface, "army" | "army-lost" | "realm">,
  { label: string; open: () => Promise<unknown> }
>;

it.each(Object.entries(PHONE_SURFACES))("stands a phone's %s in the kit's one frame", async (_, { label, open }) => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  await open();
  const surface = surfaceNamed(label);
  expect(surface?.hasAttribute("data-kit-frame")).toBe(true);
  expect(surface!.parentElement!.closest(".ui-panel")).toBeNull();
  const outermost = [...document.querySelectorAll("[data-page] .ui-panel")].filter(
    (panel) => !panel.parentElement!.closest(".ui-panel"),
  );
  expect(outermost.every((panel) => panel.hasAttribute("data-kit-frame"))).toBe(true);
  await act(async () => surface!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
  expect(surfaceNamed(label)).toBeNull();
});

it("routes the phone Realm panel through the one-panel state so it replaces Today and closes cleanly", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const realmChip = () => host.querySelector<HTMLButtonElement>(".frontier-bar button.frontier-stock-chips")!;
  expect(realmChip().getAttribute("aria-expanded")).toBe("false");
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Today"]')!.click());
  expect(surfaceNamed("Today")).not.toBeNull();
  await act(async () => realmChip().click());
  expect(surfaceNamed("Today")).toBeNull();
  expect(surfaceNamed("Realm")).not.toBeNull();
  expect(realmChip().getAttribute("aria-expanded")).toBe("true");
  await act(async () => surfaceNamed("Realm")!.querySelector<HTMLButtonElement>('button[aria-label="Close"]')!.click());
  expect(surfaceNamed("Realm")).toBeNull();
  expect(realmChip().getAttribute("aria-expanded")).toBe("false");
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
it("leaves one back to the page before the game once the Menu's Today is opened and closed", async () => {
  await enterFromAnotherPage();
  await fromMenu("Today");
  expect([surfaceNamed("Today") !== null, surfaceNamed("Menu")]).toEqual([true, null]);
  await closeFrame("Today");
  await historySettles();
  await systemBack();
  expect(window.location.pathname).toBe("/before-the-game");
});

it("closes the Menu's Today with the system back, and the next back leaves the game", async () => {
  await enterFromAnotherPage();
  await fromMenu("Today");
  await historySettles();
  await systemBack();
  expect([surfaceNamed("Today"), surfaceNamed("Menu")]).toEqual([null, null]);
  expect(window.location.pathname).toBe("/g/0x1ab9/1/map");
  await systemBack();
  expect(window.location.pathname).toBe("/before-the-game");
});

it("keeps one entry while the places swap pages, and one back closes the last", async () => {
  await enterFromAnotherPage();
  await fromMenu("Feed");
  for (const place of ["Chat", "Research"]) await pressPlace(place);
  await pressPlace("Menu");
  await historySettles();
  expect(surfaceNamed("Menu")).not.toBeNull();
  await systemBack();
  expect(["Feed", "Chat", "Research", "Menu"].map(surfaceNamed)).toEqual([null, null, null, null]);
  expect(window.location.pathname).toBe("/g/0x1ab9/1/map");
  await systemBack();
  expect(window.location.pathname).toBe("/before-the-game");
});

it("leaves no entry behind however often pages open and close", async () => {
  await enterFromAnotherPage();
  for (let round = 0; round < 3; round++) {
    await pressPlace("Menu");
    await pressPlace("Menu");
    await fromMenu("Today");
    await closeFrame("Today");
    await pressPlace("Season");
    await fromMenu("Feed");
    await closeFrame("Feed");
    await historySettles();
  }
  await systemBack();
  expect(window.location.pathname).toBe("/before-the-game");
});

it("tells a spectator on a phone that they are spectating, where a player's purse stands, as the desktop's top bar does", async () => {
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  try {
    await renderHud();
    const spectatingChip = () =>
      [...host.querySelectorAll("button")].find((button) => button.textContent === "Spectating") ?? null;
    expect(spectatingChip()).toBeNull();

    overrideSpectateIntent(true);
    await act(async () => useUIStore.setState({ isSpectating: true }));
    expect(spectatingChip()).not.toBeNull();
  } finally {
    overrideSpectateIntent(false);
    await act(async () => useUIStore.setState({ isSpectating: false }));
  }
});

/** The lab's realm 7's neighbour, realm 8 of player 0x222, its own Realm so its name tells it from the player's. */
const neighbour = (store: Parameters<NonNullable<Parameters<typeof LabGame>[0]["facts"]>>[0]) => {
  const own = store.require("Structure", { game_id: 1, entity_id: 7 });
  return { ...own, entity_id: 8n, owner: 0x222n, metadata: { ...own.metadata, realm_id: own.metadata.realm_id + 1 } };
};

/**
 * The real Frontier HUD on a visit to realm 8, as the season board's Visit starts it, with `facts` on top of the
 * neighbour's realm; returns the two realms' names.
 */
const renderVisit = async (facts: unknown[] = []) => {
  let names = { own: "", visited: "" };
  visiting.visit = { player: "0x222", structureId: 8, opensOn: null };
  await act(async () =>
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <LabGame
            mode="frontier"
            facts={(store) => {
              const visited = neighbour(store);
              names = {
                own: getStructureName(store.require("Structure", { game_id: 1, entity_id: 7 }), store).name,
                visited: getStructureName(visited, store).name,
              };
              return [
                { model: "Structure", key: "0x1ad0", value: wireRow(visited) },
                {
                  model: "RealmKnowledge",
                  key: "0x1ad4",
                  value: wireRow({ game_id: 1, structure_id: 8, learned: "0" }),
                },
                ...facts,
              ] as never;
            }}
          >
            {(store) => <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />}
          </LabGame>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
  return names;
};

// Owner, 28 October 2026, visiting another realm: "the selected panel doesnt match the actual building". The board
// shows the visited realm, so the realm panel does too, never the player's own.
it("shows the visited realm on the desktop top bar without duplicating the player's own identity", async () => {
  viewport.set(1440);
  try {
    const names = await renderVisit();
    const card = host.querySelector('section[aria-label="Realm"]')!;
    expect(names.visited).not.toBe(names.own);
    expect(card.querySelector(".frontier-realm-card__name")?.textContent).toBe(names.visited);
    expect(host.textContent).not.toContain(names.own);
    expect(card.querySelector('[aria-label="Stores"]')).not.toBeNull();
    expect(card.querySelector("[data-realm-castle]")).toBeNull();
  } finally {
    visiting.visit = null;
  }
});

it("shows the spectated player's name in the top-bar chip rather than the signed-in viewer's identity", async () => {
  viewport.set(1440);
  const { isSpectating } = useUIStore.getState();
  try {
    await act(async () => useUIStore.setState({ isSpectating: false }));
    await renderVisit();
    expect(host.querySelector("[data-spectated-player]")).toBeNull();

    await act(async () => useUIStore.setState({ isSpectating: true }));
    await shownIn("[data-spectated-player]");
    const commands = host.querySelector<HTMLElement>(".frontier-commands")!;
    const chip = commands.querySelector<HTMLElement>("[data-spectated-player]")!;
    expect(chip).not.toBeNull();
    expect(chip.textContent).toBe("Hope");
    expect(commands.textContent).not.toContain("uxplay");

    await act(async () => chip.closest("button")!.click());
    expect(host.querySelector('[data-frontier-rail] [data-right-page] section[aria-label="Season"]')).not.toBeNull();
  } finally {
    visiting.visit = null;
    await act(async () => useUIStore.setState({ isSpectating }));
  }
});

it("keeps the account sign-in chip beside the spectated player chip for a signed-out spectator", async () => {
  viewport.set(1440);
  const { isSpectating } = useUIStore.getState();
  const previousStatus = identity.status;
  try {
    identity.status = "signed-out";
    await renderVisit();
    await act(async () => useUIStore.setState({ isSpectating: true }));
    await shownIn("[data-spectated-player]");
    const commands = host.querySelector<HTMLElement>(".frontier-commands")!;
    expect(commands.querySelector<HTMLElement>("[data-spectated-player]")?.textContent).toBe("Hope");
    const account = commands.querySelector<HTMLButtonElement>('button[aria-label="Account"]');
    expect(account).not.toBeNull();
    expect(account?.textContent).toBe("Sign in");
  } finally {
    identity.status = previousStatus;
    visiting.visit = null;
    await act(async () => useUIStore.setState({ isSpectating }));
  }
});

/**
 * On a visit to realm 8, whose plot (11, 10) holds a Barracks where the player's holds a Supply yard, the plot `at` of
 * the board tapped: the card it opens, by its title, and its controls.
 */
const tapOnVisit = async (width: number, at: { innerCol: number; innerRow: number }) => {
  viewport.set(width);
  const { isSpectating, structureEntityId, selectedBuildingHex } = useUIStore.getState();
  window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=1&row=1");
  try {
    await renderVisit([
      standing("0x1ae0", 7, BuildingType.SupplyYard),
      standing("0x1ae1", 8, BuildingType.ResourceKnightT1),
    ]);
    await act(async () =>
      useUIStore.setState({ isSpectating: true, structureEntityId: 8, selectedBuildingHex: { structureId: 8, ...at } }),
    );
    const card = host.querySelector("[data-kit-sheet]");
    return {
      title: card?.getAttribute("aria-label"),
      controls: [...(card?.querySelectorAll("button") ?? [])].map(
        (each) => each.getAttribute("aria-label") ?? each.textContent,
      ),
    };
  } finally {
    visiting.visit = null;
    await act(async () => useUIStore.setState({ isSpectating, structureEntityId, selectedBuildingHex }));
  }
};

// The building the board draws and its hover names, read as it stands: the Barracks, never the player's Supply yard on
// the same plot, with nothing to order (owner, 28 October 2026: "the selected panel doesnt match the actual building").
it.each([
  ["desktop", 1440],
  ["phone", 390],
])("opens the visited realm's building on a %s's tap, read as it stands, never the player's own", async (_, width) => {
  expect(buildingName(BuildingType.ResourceKnightT1)).not.toBe(buildingName(BuildingType.SupplyYard));
  expect(await tapOnVisit(width, { innerCol: 11, innerRow: 10 })).toEqual({
    title: buildingName(BuildingType.ResourceKnightT1),
    controls: ["Close"],
  });
});

it.each([
  ["desktop", 1440],
  ["phone", 390],
])("opens the visited realm's castle on a %s's tap with no Upgrade and no research", async (_, width) => {
  const { title, controls } = await tapOnVisit(width, { innerCol: 10, innerRow: 10 });
  expect(title).toBe("Castle");
  expect(controls).toEqual(["Close"]);
});

/** The service worker's word to this window when a chat alert is pressed: what to open. */
const pressAlert = (kind: "mention" | "direct-message", target: string, tag: string) =>
  act(async () =>
    (navigator as unknown as { serviceWorker: EventTarget }).serviceWorker.dispatchEvent(
      new MessageEvent("message", { data: { type: "chat-alert-pressed", kind, target, tag } }),
    ),
  );
const chatOpen = () => host.querySelector('input[aria-label="Message"]') !== null;

it("opens chat on Global over the game when a mention's alert is pressed, the game left as it was, desktop and phone", async () => {
  Object.defineProperty(navigator, "serviceWorker", { value: new EventTarget(), configurable: true });
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  try {
    for (const width of [1440, 390]) {
      viewport.set(width);
      await renderHud();
      await act(async () => useRealtimeChatStore.getState().actions.showMessages());
      expect(chatOpen()).toBe(false);
      const places = host.querySelector('nav[aria-label="Places"]') !== null;
      await pressAlert("mention", "/chat", "mention:global");
      expect(chatOpen()).toBe(true);
      expect(useRealtimeChatStore.getState().view).toEqual({ kind: "room", zoneId: "world:global" });
      expect(host.querySelector('nav[aria-label="Places"]') !== null).toBe(places);
      act(() => root.unmount());
      remountRoot();
    }
  } finally {
    Reflect.deleteProperty(navigator, "serviceWorker");
  }
});

it("keeps chat shut for a signed-out player on a desktop: Enter opens nothing and the strip asks to sign in", async () => {
  identity.status = "signed-out";
  const requested = vi.fn();
  signIn.request = requested;
  viewport.set(1440);
  try {
    await renderHud();
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })));
    expect([chatOpen(), host.querySelector("[data-chat-pane]")]).toEqual([false, null]);
    await act(async () =>
      host.querySelector<HTMLButtonElement>('.frontier-chat-dock button[aria-label="Chat strip"]')!.click(),
    );
    expect(requested).toHaveBeenCalledOnce();
    expect(host.querySelector("[data-chat-pane]")).toBeNull();
  } finally {
    identity.status = "signed-in";
    signIn.request = () => {};
  }
});

it("lights a plot on the player's own board for its first build, the Barracks, and none on a realm they visit", async () => {
  await renderHud();
  const own = useUIStore.getState().firstBuild;
  try {
    await renderVisit();
    expect(useUIStore.getState().firstBuild).toBeNull();
  } finally {
    visiting.visit = null;
  }
  await renderHud();
  expect(useUIStore.getState().firstBuild).toBe(own);
  expect(own).toBe(BuildingType.ResourceKnightT1);
});

it.each([1440, 390])("keeps the armies dock visible in both map and Realm views at %i px", async (width) => {
  viewport.set(width);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  expect(host.querySelector('[aria-label="Armies"]')).not.toBeNull();
  if (width >= 1024) {
    expect(host.querySelector('aside[aria-label="Realm"] [aria-label="Armies"]')).not.toBeNull();
  }
  await act(async () => {
    window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=1&row=1");
    window.dispatchEvent(new Event("urlChanged"));
  });
  expect(host.querySelector('[aria-label="Armies"]')).not.toBeNull();
  if (width >= 1024) {
    expect(host.querySelector('aside[aria-label="Realm"] [aria-label="Armies"]')).not.toBeNull();
  }
});

it("keeps Chat reachable from its strip at the bottom right while visiting another realm", async () => {
  viewport.set(1440);
  try {
    await renderVisit();
    const chat = host.querySelector<HTMLButtonElement>('.frontier-chat-dock button[aria-label="Chat strip"]');
    expect(chat).not.toBeNull();
    expect(host.querySelector('nav[aria-label="Places"] button[aria-label="Research"]')).toBeNull();
    await act(async () => chat!.click());
    expect(chatOpen()).toBe(true);
  } finally {
    visiting.visit = null;
  }
});

it("orders the desktop places as Research, Feed, Season, Shop, Settings, sets Realm beside the four layers' menu, and returns to Realm on the crest", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  await renderHud();
  const labels = [...host.querySelectorAll('nav[aria-label="Places"] button')].map((button) =>
    button.getAttribute("aria-label"),
  );
  expect(labels).toEqual(["Research", "Feed", "Season", "Shop", "Settings"]);
  expect(host.querySelector('button[aria-label="Relics"]')).toBeNull();
  await act(async () => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());
  const placeTabs = [...document.querySelectorAll('[aria-label="Map view"] :is([role="tab"], [aria-pressed])')].map(
    (tab) => tab.getAttribute("aria-label"),
  );
  expect(placeTabs).toEqual(["Realm", "Surface", "Veil", "Hollow", "Deep"]);
  await act(async () => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());
  await historySettles();
  const crest = host.querySelector<HTMLButtonElement>(".frontier-realm-card__identity")!;
  expect(crest.querySelector('img[src*="portraits"]')).toBeNull();
  await act(async () => crest.click());
  expect(window.location.pathname).toMatch(/\/hex$/);
});

it("opens nothing in the desktop rail as the player enters the Realm: Build waits for a plot pressed", async () => {
  viewport.set(1440);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  const buildSheet = () => document.querySelector('[data-rail-panel] [data-kit-sheet][aria-label="Build"]');
  try {
    await renderHud();
    expect(buildSheet()).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>(".frontier-realm-card__identity")!.click());
    expect(window.location.pathname).toMatch(/\/hex$/);
    expect(buildSheet()).toBeNull();
    expect(useUIStore.getState().selectedBuildingHex).toBeNull();
  } finally {
    act(() => useUIStore.getState().setSelectedBuildingHex(null));
  }
});

it("opens Shop from the 1440 px top bar Fragments socket once Fragments are held", async () => {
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

  const fragmentsButton = host.querySelector<HTMLButtonElement>('[data-store="fragments"] button');
  expect(fragmentsButton).not.toBeNull();
  expect(fragmentsButton?.getAttribute("aria-label")).toBe(wordTable.shop.fragments(15));
  expect(fragmentsButton?.textContent).toContain("15");

  await act(async () => fragmentsButton!.click());
  expect(host.querySelector("[data-kit-sheet] [data-shop=closed]")).not.toBeNull();
  expect(document.querySelector(`[aria-label="${wordTable.shop.title}"] .ui-frame__head .ui-chip`)).toBeNull();
  expect(document.querySelector(`[data-shop-offer="seal"]`)).toBeNull();
  expect(document.querySelector("[data-offer-buy]")).toBeNull();
});

describe("an explore on a crowded map", () => {
  const RIVALS = 120;
  const HELD_STORIES = 40;
  const WALKERS = ["rows", "entries", "inGame", "structuresOwnedBy", "armiesAtHome"] as const;
  const MARKS_EVERY_REALM_AND_ARMY = "bottom-right-panel/minimap-markers.ts";

  const countReads = (store: NativeFactStore) => {
    const walked = new Map<string, number>();
    const caller = () => {
      const frames = (new Error().stack ?? "")
        .split("\n")
        .map((line) => /(?:apps\/game\/src|packages\/core\/src)\/[^\s)]+?:\d+/.exec(line)?.[0])
        .filter(
          (frame): frame is string =>
            Boolean(frame) && !frame!.includes("native-fact-store") && !frame!.includes("frontier-hud.test"),
        );
      const app = frames.find((frame) => frame.startsWith("apps/"));
      return frames[0] === app ? (app ?? "?") : `${frames[0]} <- ${app ?? "?"}`;
    };
    for (const name of WALKERS) {
      const walk = (store[name] as (...args: unknown[]) => Iterable<unknown>).bind(store);
      (store as unknown as Record<string, unknown>)[name] = function* (...args: unknown[]) {
        const at = `${name} ${caller()}`;
        for (const row of walk(...args)) {
          walked.set(at, (walked.get(at) ?? 0) + 1);
          yield row;
        }
      };
    }
    return walked;
  };

  const rivals = (store: NativeFactStore, count: number) => {
    const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
    const armies = [...store.armiesAtHome(1, 7)];
    const spires = [...store.rows("ExpeditionSpire")].filter((spire) => spire.structure_id === 7n);
    const revealed = [...store.rows("TileOpt")];
    return Array.from({ length: count }, (_, index) => {
      const id = 50_000 + index;
      const shift = 1_000 + index * 9;
      const owner = `0x${(0x9000 + index).toString(16)}`;
      const tileOf = (entity: number | bigint, as: number) => {
        const tile = store.entityOccupancy(1, entity);
        return tile ? [{ model: "TileOccupancy", row: { ...tile, col: tile.col + shift, entity_id: as } }] : [];
      };
      const facts: { model: string; row: Record<string, unknown> }[] = [
        { model: "Structure", row: { ...realm, entity_id: id, owner } },
        ...tileOf(7, id),
        ...spires.map((spire) => ({
          model: "ExpeditionSpire",
          row: {
            ...spire,
            structure_id: id,
            location: spire.location && { ...spire.location, x: spire.location.x + shift },
          },
        })),
        ...revealed.map((tile) => ({ model: "TileOpt", row: { ...tile, col: tile.col + shift } })),
        ...armies.flatMap((army, at) => [
          { model: "ExplorerTroops", row: { ...army, explorer_id: id * 10 + at, owner: id } },
          ...tileOf(army.explorer_id, id * 10 + at),
        ]),
        ...revealed.map((tile, at) => ({
          model: "ExpeditionSite",
          row: {
            game_id: 1,
            entity_id: id * 100 + at,
            category: StructureType.Camp,
            initial_guard_count: 1n,
            alt: false,
            col: tile.col + shift,
            row: tile.row,
            clear: null,
          },
        })),
      ];
      return facts.map(({ model, row }, at) => ({
        model,
        key: `0xc${index.toString(16).padStart(4, "0")}${at.toString(16).padStart(4, "0")}`,
        value: wireFact(row),
      }));
    }).flat();
  };

  const tellExploreStory = (owner: bigint, at: { col: number; row: number }, order: number) => {
    const hex = (value: number | bigint) => `0x${value.toString(16)}`;
    const shard = requireShard();
    acceptGameSyncStoryEvent(
      {
        model: "StoryEvent",
        key: hex(0xd00000 + order),
        value: {
          game_id: "0x1",
          order: hex(order),
          index: "0x0",
          owner: hex(owner),
          entity_id: "0x0",
          tx_hash: hex(0x5000 + order),
          story: {
            ExplorationReward: {
              coord: { x: hex(at.col), y: hex(at.row), alt: false },
              amount: "0x1",
              receiver: "0x7",
              explorer_id: "0x1",
              resource_type: "0x26",
            },
          },
          timestamp: hex(100 + order),
          event_position: {
            block_number: 35 + order,
            transaction_hash: hex(0x5000 + order),
            transaction_index: 0,
            event_index: 0,
          },
        },
      } as never,
      { chainId: shard.chainId, worldAddress: shard.worldAddress, gameId: 1 },
      { block: 35 + order, preconfirmed: false },
    );
  };

  const exploreOnce = (store: NativeFactStore, army: NativeRows["ExplorerTroops"], teller: bigint) => {
    const tile = store.entityOccupancy(1, army.explorer_id)!;
    let col = tile.col + 1;
    while (store.get("TileOpt", { game_id: 1, alt: false, col, row: tile.row })) col += 1;
    const next = { ...tile, col };
    tellExploreStory(teller, next, HELD_STORIES);
    store.applyFacts([
      { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", tile)!, value: null },
      { model: "TileOccupancy", key: "0xe0e1", value: wireFact(next) },
      {
        model: "TileOpt",
        key: "0xe0e2",
        value: { game_id: 1, alt: false, col: next.col, row: next.row, data: "0" },
      },
      {
        model: "ExplorerTroops",
        key: store.wireKeyOf("ExplorerTroops", army)!,
        value: wireFact({ ...army, troops: { ...army.troops, count: army.troops.count - 1n } }),
      },
    ] as never);
  };

  const MINIMAP_PARTS = ["HexMinimap", "HudIconButton", "HudMinimapFrame", "Icon2", "WorldMinimap"];

  const anExplore = async (count: number, explorer: "own" | "rival") => {
    let shown!: NativeFactStore;
    await act(async () =>
      root.render(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <LabGame
              mode="frontier"
              facts={(store) => {
                const scenario = actionsScenario().store;
                const missing = rowsOf(scenario).filter(
                  ({ model, value }) => store.wireKeyOf(model as never, value as never) === undefined,
                );
                return [...missing, ...rivals(scenario, count)];
              }}
            >
              {(store) => {
                shown = store;
                return <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />;
              }}
            </LabGame>
          </QueryClientProvider>
        </MemoryRouter>,
      ),
    );
    const army = [...shown.armiesAtHome(1, 7)][0]!;
    const stands = shown.entityOccupancy(1, army.explorer_id)!;
    const player = BigInt(shown.require("Structure", { game_id: 1, entity_id: 7 }).owner);
    const rival = [...shown.armiesAtHome(1, 50_000)][0];
    const explored = explorer === "rival" ? { army: rival!, teller: 0x9000n } : { army, teller: player };
    const revealed = [...shown.rows("TileOpt")];
    await act(async () => {
      for (let order = 0; order < HELD_STORIES; order += 1)
        tellExploreStory(player, revealed[order % revealed.length]!, order);
    });
    await act(async () =>
      useUIStore
        .getState()
        .selectOnMap({ kind: "army", entityId: Number(army.explorer_id), tile: { col: stands.col, row: stands.row } }),
    );
    const walked = countReads(shown);
    const depth = Error.stackTraceLimit;
    Error.stackTraceLimit = 60;
    const drawn = await drawsWhile(() => act(async () => exploreOnce(shown, explored.army, explored.teller)));
    Error.stackTraceLimit = depth;
    act(() => root.unmount());
    remountRoot();
    resetGameSyncStoryEvents();
    return { walked, drawn };
  };

  it("reads no more rows for one explore in a crowded game than in an empty one", async () => {
    window.history.replaceState(null, "", "/g/0x1ab9/1/map");
    const { walked: alone } = await anExplore(0, "own");
    const { walked: crowded } = await anExplore(RIVALS, "own");
    const grown = [...crowded].filter(
      ([at, rows]) => rows > (alone.get(at) ?? 0) && !at.includes(MARKS_EVERY_REALM_AND_ARMY),
    );
    const minimapGrew = [...crowded].some(
      ([at, rows]) => at.includes(MARKS_EVERY_REALM_AND_ARMY) && rows > (alone.get(at) ?? 0),
    );
    expect(minimapGrew).toBe(true);
    expect(grown).toEqual([]);
  });

  it("draws the HUD again for the player's own explore, and only the minimap for a rival's", async () => {
    window.history.replaceState(null, "", "/g/0x1ab9/1/map");
    const own = (await anExplore(RIVALS, "own")).drawn;
    const rival = (await anExplore(RIVALS, "rival")).drawn;
    expect(hudPartsDrawn(own)).toEqual({ root: false, body: true });
    expect([...rival.keys()].toSorted()).toEqual(MINIMAP_PARTS);
  });
});
