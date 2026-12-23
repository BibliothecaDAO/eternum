import { SeasonOver } from "@/launcher/season/season-over";
import { mapRouteHex } from "@/play/navigation/play-route";
import { LAYER_VIEW_REQUEST_EVENT, type LayerViewRequest } from "@/three/scenes/worldmap-layer-request";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { MemoryRouter } from "react-router-dom";
import { useOpeningStore } from "@/ui/features/frontier/opening/opening-store";
import { beforeEach, expect, it, vi } from "vitest";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { deepViewFor, type GameClientSetup, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { sellingFragments } from "@/testing/frontier/fragments-fixture";
import { accountAnswers } from "@/shell/standing-prompts-fixture";
import { stateSettles } from "@/testing/settles";
import { useMapLessonStore } from "@/hooks/store/use-map-lesson-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { OPENING_RULES } from "@/ui/features/frontier/opening/opening-fixtures";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { configManager, Position, readExpeditionRules, setBlockTimestampSource } from "@bibliothecadao/eternum";
import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { wire as wireFact } from "@/testing/frontier/facts";
import { clearedCampAt, siteAt } from "@/lab/game/after-battle-scenario";
import { raceScenario } from "@/lab/game/race-scenario";
import { revealedTile } from "@/lab/game/spire-scenario";
import { SITE } from "@/ui/features/frontier/sites/site-fixture";
import { LabGame } from "@/testing/frontier/lab-game";
import { FrontierAspectPage } from "@/ui/features/frontier/aspect/aspect-page";
import { setActiveGame } from "@/runtime/world";
import { FrontierHud } from "@/ui/features/frontier/frontier-hud";
import { STANDING_PROMPTS } from "@realms-world/identity";
import { BiomeType, BuildingType, rankName, RealmLevels } from "@bibliothecadao/types";
import {
  viewport,
  host,
  root,
  shownStore,
  keepStore,
  renderHud,
  shownIn,
  closeIn,
  wireRow,
  standing,
  SEASON_PAGE,
  pinChainTicks,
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
vi.mock("@realms-world/identity", async (original) => ({
  ...(await original<typeof import("@realms-world/identity")>()),
  fetchIdentityProfiles: async (_origin: string, accounts: string[]) =>
    Object.fromEntries(
      accounts.map((account) => [account, { name: account === "0x222" ? "Hope" : null, portrait: null }]),
    ),
}));

playFrontierHud();

beforeEach(() =>
  useIdentitySessionStore.getState().applySession({
    user: { id: "u1", realmsId: "", name: "uxplay", email: "uxplay@example.com", address: "0x7" },
  } as never),
);

it("draws Season ranks and depths outside streamed scope", async () => {
  const entry = (rank: number, level: number, depth: number) => ({
    has_wonder: rank === 4,
    address: `0x${(0xa00 + rank).toString(16)}`,
    structure_id: String(900 + rank),
    rank,
    sites_cleared: { total: 10 - rank, camps: 0, rifts: 0, ruins: 0, beasts: 0, veil_bosses: 0, deep_shadows: 0 },
    chests_earned: 0,
    rewards: { lords: "0", essence: "0", labor: "0" },
    deepest_depth: depth,
    level,
    order: rank,
  });
  const board = {
    game_id: "1",
    mode: "frontier",
    entries: [entry(1, 3, 3), entry(2, 1, 2), entry(3, 0, 0), entry(4, 2, 1)],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL) =>
      String(url).includes("/leaderboard")
        ? new Response(JSON.stringify(board), { status: 200 })
        : new Response(JSON.stringify({ blocked: [], version: 0 }), { status: 200 }),
    ),
  );
  viewport.set(1920);
  await renderHud();
  for (const entry of board.entries)
    expect(shownStore.get("Structure", { game_id: 1, entity_id: BigInt(entry.structure_id) })).toBeUndefined();
  const season = host.querySelector<HTMLButtonElement>('[aria-label="Places"] button[aria-label="Season"]')!;
  await act(async () => season.click());
  const badges = () =>
    [...host.querySelectorAll('section[aria-label="Season"] [role="img"]')]
      .map((badge) => badge.getAttribute("aria-label"))
      .filter((label) => /Settlement|City|Kingdom|Empire/.test(label ?? ""));
  await vi.waitFor(() =>
    expect(badges()).toEqual(["Empire · Deep", "City · Hollow", rankName(0), "Wonder · Kingdom · Veil"]),
  );
  const paintings = [...host.querySelectorAll('section[aria-label="Season"] [role="img"]')]
    .filter((badge) => /Settlement|City|Kingdom|Empire/.test(badge.getAttribute("aria-label") ?? ""))
    .map((badge) => badge.querySelector("img")?.getAttribute("src")?.split("/").pop());
  expect(paintings).toEqual(["realm-3.webp", "realm-1.webp", "realm-0.webp", "wonder-insight-realm-2.webp"]);
});

const openSeasonWith = async (prize: unknown) => {
  const entry = (address: string, rank: number, sites: number) => ({
    address,
    structure_id: String(900 + rank),
    rank,
    sites_cleared: { total: sites, camps: sites, rifts: 0, ruins: 0, beasts: 0, veil_bosses: 0, deep_shadows: 0 },
    chests_earned: 0,
    rewards: { lords: "0", essence: "0", labor: "0" },
    deepest_depth: 1,
    level: 1,
    order: rank,
  });
  const board = { game_id: "1", mode: "frontier", entries: [entry("0xa01", 1, 9), entry("0xa02", 2, 0)], prize };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL) =>
      String(url).includes("/leaderboard")
        ? new Response(JSON.stringify(board), { status: 200 })
        : new Response(JSON.stringify({ blocked: [], version: 0 }), { status: 200 }),
    ),
  );
  await renderHud();
  const places = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Places"] button')];
  const seasonButton = places.find((button) => button.getAttribute("aria-label") === "Season");
  if (seasonButton) await act(async () => seasonButton.click());
  else {
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Menu"]')!.click());
    const row = [...document.querySelectorAll<HTMLButtonElement>('section[aria-label="Menu"] button')].find((button) =>
      button.textContent?.startsWith("Season"),
    )!;
    await act(async () => row.click());
  }
  await shownIn(
    'section[aria-label="Season"] button[aria-label="Season prizes"], section[aria-label="Season"] ol[aria-label="Season prizes"]',
  );
  const folded = document.querySelector<HTMLButtonElement>(
    'section[aria-label="Season"] button[aria-label="Season prizes"]',
  );
  if (folded) await act(async () => folded.click());
  const podium = document.querySelector('section[aria-label="Season"] ol[aria-label="Season prizes"]');
  return {
    tiles: [...(podium?.querySelectorAll("li[data-place]") ?? [])].map((tile) => tile.textContent),
    words: podium?.textContent ?? null,
  };
};

it.each([390, 1440])(
  "says the season's prize pool is not published yet at %i px, from Herald's board",
  async (width) => {
    viewport.set(width);
    const { tiles, words } = await openSeasonWith(null);
    expect(tiles).toEqual(["2—", "1—", "3—"]);
    expect(words).toContain(wordTable.poolNotPublished);
  },
);

it.each([390, 1440])(
  "names the season's fixed winners by their receipts at %i px, a place still being awarded",
  async (width) => {
    viewport.set(width);
    const { tiles } = await openSeasonWith({
      pool: "300",
      top_n: 3,
      count: 2,
      awards: [{ rank: 1, address: "0xa02", lords: "200" }],
    });
    expect(tiles).toHaveLength(2);
    expect(tiles[0]).toBe("2100Pending");
    expect(tiles[1]).toMatch(/^1200/);
    expect(tiles[1]).not.toContain("Open");
  },
);

const openingLoaded = () =>
  stateSettles(() =>
    expect(useOpeningStore.getState()).toMatchObject({
      loaded: true,
      status: expect.stringMatching(/^(signed-out|ready)$/),
    }),
  );

it("keeps the extended season live past its old end and reloads its final day from fresh facts", async () => {
  const { useChainTimeStore } = await import("@/hooks/store/use-chain-time-store");
  const { useBlockTimestampStore } = await import("@/hooks/store/use-block-timestamp-store");
  const { configManager, setBlockTimestampSource } = await import("@bibliothecadao/eternum");
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ blocked: [], entries: [], games: [] })),
  );
  const approved = {
    start: 1792575960,
    oldEnd: 1793151960,
    end: 1793439960,
    seed: "0x5b0a63f717733291c17fc3ecf7ead6e4bd6ae7157150430908152aad0d4ef09",
    dayUnit: 14400,
  };
  let currentTime = approved.start;
  const advance = async (now: number) =>
    act(async () => {
      currentTime = now;
      useChainTimeStore.getState().anchor({ timestamp: now * 1000 });
      useBlockTimestampStore.getState().tick();
    });
  const boot = async (now: number) => {
    await act(async () => root.render(null));
    await act(async () =>
      root.render(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <LabGame
              mode="frontier"
              facts={(store) => {
                useChainTimeStore.getState().anchor({ timestamp: now * 1000 });
                currentTime = now;
                setBlockTimestampSource(() => currentTime);
                useBlockTimestampStore.setState({ currentBlockTimestamp: now });
                return [
                  {
                    model: "GameRegistry",
                    key: "0x3",
                    value: {
                      ...store.require("GameRegistry", { game_id: 1 }),
                      start_main_at: String(approved.start),
                      start_settling_at: String(approved.start),
                      scheduled_end_at: String(approved.end),
                      end_at: String(approved.end),
                      seed: approved.seed,
                      settled: false,
                    },
                  },
                  {
                    model: "SliceRules",
                    key: "0x100",
                    value: {
                      ...store.require("SliceRules", { game_id: 1 }),
                      day_unit_seconds: approved.dayUnit,
                    },
                  },
                ];
              }}
            >
              {(store) => <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />}
            </LabGame>
          </QueryClientProvider>
        </MemoryRouter>,
      ),
    );
  };
  viewport.set(1440);
  await boot(approved.oldEnd - 1);
  expect(host.querySelector('[role="timer"]')?.getAttribute("aria-label")).toContain("Day 10");
  await advance(approved.oldEnd);
  expect(host.querySelector('[role="timer"]')?.getAttribute("aria-label")).toContain("Day 11");
  expect(host.textContent).not.toContain(wordTable.topBar.gameFinished);
  await boot(approved.oldEnd);
  expect(host.querySelector('[role="timer"]')?.getAttribute("aria-label")).toContain("Day 11");
  expect(host.textContent).not.toContain(wordTable.topBar.gameFinished);
  expect(configManager.getSeasonConfig().endAt).toBe(approved.end);
  await boot(approved.end - 1);
  expect(host.querySelector('[role="timer"]')?.getAttribute("aria-label")).toContain("Day 15");
  expect(host.textContent).not.toContain(wordTable.topBar.gameFinished);
  await advance(approved.end);
  expect(host.textContent).toContain(wordTable.topBar.gameFinished);
  await boot(approved.end);
  expect(host.textContent).toContain(wordTable.topBar.gameFinished);
  expect(host.querySelector('button[aria-label="Today"]')).toBeNull();
});

it("moves to the World map at the Deep hex when Go to Deep is pressed from the Realm view, dives on the map, and hides Go to Deep once the season ends", async () => {
  const requested: LayerViewRequest[] = [];
  const onRequest = (event: Event) => requested.push((event as CustomEvent<LayerViewRequest>).detail);
  window.addEventListener(LAYER_VIEW_REQUEST_EVENT, onRequest);
  const drawRace = async (finished: boolean, onClose: () => void) => {
    const scenario = raceScenario(finished);
    scenario.store.setSnapshot({ gameId: 1, actor: scenario.player, timestamp: scenario.startsAt, complete: true });
    configManager.setActiveGame(1);
    setActiveGame({ chainId: "SHARD", gameId: 1, name: "SHARD" });
    configManager.setStore(scenario.store);
    setBlockTimestampSource(() => scenario.startsAt);
    useAccountStore.setState({ account: { address: scenario.player } as never });
    await act(async () =>
      root.render(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <GameProvider
              value={{ store: scenario.store } as unknown as GameClientSetup}
              account={{ address: scenario.player } as never}
            >
              <FrontierAspectPage onClose={onClose} />
            </GameProvider>
          </QueryClientProvider>
        </MemoryRouter>,
      ),
    );
    return scenario;
  };
  const goToDeep = () =>
    [...host.querySelectorAll<HTMLButtonElement>(`${SEASON_PAGE} button`)].find((button) =>
      button.textContent?.includes(wordTable.aspectPage.goToDeep),
    );
  try {
    window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=1&row=1");
    window.dispatchEvent(new Event("urlChanged"));
    const onClose = vi.fn();
    const active = await drawRace(false, onClose);
    const spacing = active.store.require("SettlementRules", { game_id: 1 }).spacing;
    const deepTarget = deepViewFor(active.store, 1, 7n, spacing);
    const expectedHex = mapRouteHex(Position.fromContract({ x: deepTarget.col, y: deepTarget.row }));

    await act(async () => goToDeep()!.click());
    expect(window.location.pathname).toBe("/g/0x1ab9/1/map");
    expect(window.location.search).toBe(`?col=${expectedHex.col}&row=${expectedHex.row}`);
    expect(requested).toEqual([]);
    expect(onClose).toHaveBeenCalledTimes(1);

    await act(async () => goToDeep()!.click());
    expect(requested).toEqual([deepTarget]);
    expect(onClose).toHaveBeenCalledTimes(2);

    await drawRace(true, onClose);
    expect(host.querySelector("[data-season-board]")).not.toBeNull();
    expect(goToDeep()).toBeUndefined();
  } finally {
    setBlockTimestampSource(null);
    window.removeEventListener(LAYER_VIEW_REQUEST_EVENT, onRequest);
  }
});

it.each([
  ["desktop", 1440],
  ["phone", 390],
] as const)(
  "keeps the active tutorial visible on %s (%i px) across view switches and army selection, confirms completion, and persists across reload",
  async (layout, width) => {
    const { useOpeningStore } = await import("./opening/opening-store");
    const { entityHomeNamespace, expeditionRealmSite, setBuildingCount } = await import("@bibliothecadao/eternum");
    const { nativeResearchConstants } = await import("@bibliothecadao/eternum/game-client");
    const { ResourcesIds, TileOccupier, RESOURCE_PRECISION, RESOURCE_PRECISION_BIGINT } =
      await import("@bibliothecadao/types");
    const { default: rowFixture } =
      await import("../../../../../../contracts/l3/world-native/schema/fixtures/row-set.json");
    const [packed1, packed2, packed3] = setBuildingCount(BuildingType.ResourceKnightT1, [0n, 0n, 0n], 1);
    pinChainTicks(350);

    viewport.set(width);
    localStorage.clear();
    useOpeningStore.setState({
      owner: null,
      loaded: false,
      status: "signed-out",
      reached: new Set(),
      seen: new Set(),
      unsent: { reached: new Set(), seen: new Set() },
      showing: null,
      confirmed: null,
      onDevice: false,
    });

    let siteHex = { col: 2, row: 2 };
    const mountTutorialHud = async (explored = false) => {
      await act(async () => root.render(null));
      await act(async () =>
        root.render(
          <MemoryRouter>
            <QueryClientProvider client={new QueryClient()}>
              <LabGame
                mode="frontier"
                facts={(store) => {
                  const baseRules = readExpeditionRules(store, 1)!;
                  const longRules = { ...baseRules, dayUnitSeconds: 3_600, endAt: 200_000, scheduledEndAt: 200_000 };
                  siteHex = expeditionRealmSite(longRules, entityHomeNamespace(7n), 350)!;
                  const facts: unknown[] = [
                    ...sellingFragments(store),
                    {
                      model: "GameRegistry",
                      key: "0x3",
                      value: wireRow({
                        ...store.require("GameRegistry", { game_id: 1 }),
                        end_at: "200000",
                        scheduled_end_at: "200000",
                      }),
                    },
                    {
                      model: "SliceRules",
                      key: "0x100",
                      value: wireRow({
                        ...store.require("SliceRules", { game_id: 1 }),
                        day_unit_seconds: 3_600,
                      }),
                    },
                    { model: "HomeAspect", key: "0x8a01", value: { game_id: 1, home: "7", aspect: 1 } },
                    standing("0x8a02", 7, BuildingType.ResourceKnightT1),
                    {
                      model: "StructureBuildings",
                      key: "0xb7",
                      value: {
                        game_id: 1,
                        entity_id: "7",
                        packed_counts_1: String(packed1),
                        packed_counts_2: String(packed2),
                        packed_counts_3: String(packed3),
                        population: { current: 2, max: 6 },
                      },
                    },
                    {
                      model: "ResourceProduction",
                      key: "0x8a0a",
                      value: {
                        game_id: 1,
                        entity_id: 7,
                        resource_type: ResourcesIds.Knight,
                        building_count: 1,
                        production_rate: String(RESOURCE_PRECISION),
                        output_amount_left: "0",
                        last_settled_at: 350,
                        remainder: 0,
                      },
                    },
                    {
                      model: "TileOpt",
                      key: "0x8a04",
                      value: { game_id: 1, alt: false, col: siteHex.col, row: siteHex.row, data: "0" },
                    },
                    {
                      model: "ExplorerTroops",
                      key: "0x8a05",
                      value: {
                        game_id: 1,
                        explorer_id: 70,
                        owner: 7,
                        troops: {
                          ...rowFixture.expected.value.troops,
                          count: String(100n * RESOURCE_PRECISION_BIGINT),
                          stamina: { Inline: { amount: "100", settled_at: "360", remainder: 0 } },
                        },
                      },
                    },
                    { model: "ArmyDay", key: "0x8a06", value: { game_id: 1, explorer_id: 70, day: 0 } },
                    {
                      model: "ArmyProgress",
                      key: "0x8a09",
                      value: {
                        game_id: 1,
                        explorer_id: 70,
                        logistics: 0,
                        oath_slots: nativeResearchConstants.OATH_SLOTS_FIRST,
                        oaths: 0,
                        oath_pick: 0,
                      },
                    },
                    {
                      model: "TileOccupancy",
                      key: "0x8a07",
                      value: {
                        game_id: 1,
                        alt: false,
                        col: siteHex.col + 1,
                        row: siteHex.row,
                        entity_id: 70,
                        category: TileOccupier.ExplorerKnightT1,
                        is_structure: false,
                      },
                    },
                  ];
                  if (explored) {
                    facts.push({
                      model: "TileOpt",
                      key: "0x8a08",
                      value: { game_id: 1, alt: false, col: siteHex.col + 2, row: siteHex.row, data: "0" },
                    });
                  }
                  return facts;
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
    };

    try {
      window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=2&row=2");
      useUIStore.getState().deselectEntity();
      await mountTutorialHud(false);
      await shownIn('[data-tutorial-dock="explore"][data-tutorial-status="showing"]');

      expect(useOpeningStore.getState().showing).toBe("explore");
      const initialDock = document.querySelector<HTMLElement>(
        '[data-tutorial-dock="explore"][data-tutorial-status="showing"]',
      );
      expect(initialDock).not.toBeNull();
      expect(initialDock?.dataset.tutorialForm).toBe("card");
      expect(initialDock?.querySelector("[data-tutorial-action]")?.textContent).toContain(
        wordTable.opening.actions.explore[layout],
      );

      await act(async () => {
        window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=2&row=2");
        window.dispatchEvent(new Event("urlChanged"));
      });
      expect(useOpeningStore.getState().showing).toBe("explore");
      expect(document.querySelector('[data-tutorial-dock="explore"][data-tutorial-status="showing"]')).not.toBeNull();

      const armyButton = host.querySelector<HTMLButtonElement>('[aria-label="Armies"] button');
      expect(armyButton).not.toBeNull();
      await act(async () => armyButton!.click());
      if (layout === "desktop") {
        expect(document.querySelector('section[aria-label="100 Knights"]')).not.toBeNull();
      }
      expect(useOpeningStore.getState().showing).toBe("explore");
      expect(document.querySelector('[data-tutorial-dock="explore"][data-tutorial-status="showing"]')).not.toBeNull();

      const enemyTile = { col: siteHex.col + 2, row: siteHex.row };
      const guard = { ...rowFixture.expected.value.troops, count: String(10n * RESOURCE_PRECISION_BIGINT) };
      await act(async () =>
        shownStore.applyFacts([
          revealedTile("0x8a08", enemyTile, BiomeType.Grassland),
          ...siteAt(shownStore, enemyTile, guard),
        ] as never),
      );
      await shownIn('[data-tutorial-dock="explore"][data-tutorial-status="completed"]');

      const confirmed = document.querySelector<HTMLElement>(
        '[data-tutorial-dock="explore"][data-tutorial-status="completed"]',
      );
      expect(confirmed).not.toBeNull();
      expect(confirmed?.textContent).toContain(wordTable.opening.completed.explore.title);

      const closeConfirmed = closeIn(confirmed!);
      expect(closeConfirmed).not.toBeNull();
      await act(async () => closeConfirmed!.click());
      const fight = document.querySelector<HTMLElement>(
        '[data-tutorial-dock="attack"][data-tutorial-status="showing"]',
      );
      expect(fight?.textContent).toContain(
        wordTable.opening.lines.attack({ ...OPENING_RULES, firstFight: { tile: enemyTile, attacks: 1 } }),
      );
      expect(useMapLessonStore.getState().lesson).toEqual({ kind: "attack", tile: enemyTile });

      await act(async () =>
        shownStore.applyFacts([clearedCampAt(enemyTile, { key: "0x72", entityId: SITE })] as never),
      );
      const won = document.querySelector<HTMLElement>(
        '[data-tutorial-dock="attack"][data-tutorial-status="completed"]',
      );
      expect(won?.textContent).toContain(
        wordTable.opening.completed.attack.line({
          ...OPENING_RULES,
          firstWin: { resource: ResourcesIds.Essence, amount: 4_800 },
        }),
      );
      expect(useMapLessonStore.getState().lesson).toBeNull();
      await act(async () => closeIn(won!)!.click());
      expect(document.querySelector("[data-tutorial-dock]")).toBeNull();

      await act(async () => {
        window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=2&row=2");
        window.dispatchEvent(new Event("urlChanged"));
      });
      expect(document.querySelector("[data-tutorial-dock]")).toBeNull();

      useOpeningStore.setState({
        owner: null,
        loaded: false,
        status: "signed-out",
        reached: new Set(),
        seen: new Set(),
        unsent: { reached: new Set(), seen: new Set() },
        showing: null,
        confirmed: null,
        onDevice: false,
      });
      await mountTutorialHud(false);
      await openingLoaded();
      expect(document.querySelector("[data-tutorial-dock]")).toBeNull();
    } finally {
      localStorage.clear();
    }
  },
);

it("shows the day-end tutorial once in the last hour with own Aspect and reads non-zero Barracks output on a fresh realm", async () => {
  const { formatRate } = await import("@bibliothecadao/types");
  const { buildingOutput } = await import("@/ui/shared/lib/building-output");
  const { clearConfirmedTutorial, useOpeningStore } = await import("./opening/opening-store");
  pinChainTicks(350);

  viewport.set(390);
  localStorage.clear();
  const resetMemory = () =>
    useOpeningStore.setState({
      owner: null,
      loaded: false,
      status: "signed-out",
      reached: new Set(),
      seen: new Set(),
      unsent: { reached: new Set(), seen: new Set() },
      showing: null,
      confirmed: null,
      onDevice: false,
    });

  let shownStore: NativeFactStore | null = null;
  const mountWithDayUnit = async (dayUnitSeconds: number) => {
    await act(async () => root.render(null));
    await act(async () =>
      root.render(
        <MemoryRouter>
          <QueryClientProvider client={new QueryClient()}>
            <LabGame
              mode="frontier"
              facts={(store) => [
                {
                  model: "GameRegistry",
                  key: "0x3",
                  value: wireRow({
                    ...store.require("GameRegistry", { game_id: 1 }),
                    end_at: "200000",
                    scheduled_end_at: "200000",
                  }),
                },
                {
                  model: "SliceRules",
                  key: "0x100",
                  value: wireRow({
                    ...store.require("SliceRules", { game_id: 1 }),
                    day_unit_seconds: dayUnitSeconds,
                  }),
                },
                { model: "HomeAspect", key: "0x8a01", value: { game_id: 1, home: "7", aspect: 1 } },
              ]}
            >
              {(store) => {
                shownStore = store;
                return <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(store, 1)!} />;
              }}
            </LabGame>
          </QueryClientProvider>
        </MemoryRouter>,
      ),
    );
  };

  try {
    window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=2&row=2");
    resetMemory();
    await mountWithDayUnit(3_600);
    await shownIn('[data-tutorial-dock="barracks"]');
    const barracksDock = document.querySelector<HTMLElement>('[data-tutorial-dock="barracks"]');
    expect(barracksDock).not.toBeNull();
    const expectedRate = formatRate(
      buildingOutput(
        shownStore!,
        shownStore!.require("Structure", { game_id: 1, entity_id: 7 }),
        BuildingType.ResourceKnightT1,
        { level: 0, touching: [] },
      ).total,
    );
    expect(expectedRate).not.toBe("0/min");
    expect(barracksDock?.textContent).toContain(`${expectedRate} Knights`);

    resetMemory();
    localStorage.clear();
    await act(async () => {
      const { seeLine } = await import("./opening/opening-store");
      await seeLine("barracks");
      await seeLine("deploy");
      await seeLine("explore");
    });
    await mountWithDayUnit(100);
    await shownIn('[data-tutorial-dock="day-end"][data-tutorial-status="showing"]');
    const dayEndDock = document.querySelector<HTMLElement>(
      '[data-tutorial-dock="day-end"][data-tutorial-status="showing"]',
    );
    expect(dayEndDock).not.toBeNull();
    expect(dayEndDock?.dataset.tutorialAspect).toBe("1");
    const { OPENING_RULES } = await import("./opening/opening-fixtures");
    expect(dayEndDock?.textContent).toContain(
      wordTable.opening.titles["day-end"]({ ...OPENING_RULES, dayLeftSeconds: 60 }),
    );
    expect(dayEndDock?.dataset.tutorialForm).toBe("card");
    expect(dayEndDock?.textContent).toContain(wordTable.opening.lines["day-end"]());

    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Today"]')!.click());
    await vi.waitFor(() => expect(useOpeningStore.getState().confirmed).toBe("day-end"));
    await act(async () =>
      document.querySelector<HTMLButtonElement>('section[aria-label="Today"] button[aria-label="Close"]')!.click(),
    );
    const dayEndConfirmed = document.querySelector<HTMLElement>(
      '[data-tutorial-dock="day-end"][data-tutorial-status="completed"]',
    );
    expect(dayEndConfirmed).not.toBeNull();
    expect(dayEndConfirmed!.querySelectorAll('button[aria-label="Close"]')).toHaveLength(1);
    await act(async () => clearConfirmedTutorial());
    expect(document.querySelector('[data-tutorial-dock="day-end"]')).toBeNull();

    resetMemory();
    await mountWithDayUnit(100);
    await openingLoaded();
    expect(document.querySelector('[data-tutorial-dock="day-end"]')).toBeNull();
  } finally {
    localStorage.clear();
  }
});

it("keeps What's new off a new realm's tutorial step, and the next step off What's new", async () => {
  const account = accountAnswers();
  for (const prompt of STANDING_PROMPTS) if (prompt !== "whats-new") account.seen.add(prompt);
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => account.add(additions));
  useIdentitySessionStore.getState().applySession({
    user: { id: "u1", realmsId: "0x7", name: "uxplay", createdAt: "2026-01-01T00:00:00.000Z" },
  } as never);
  pinChainTicks(350);
  viewport.set(390);
  window.history.replaceState(null, "", "/g/0x1ab9/1/hex?col=2&row=2");
  const news = () => document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${wordTable.app.whatsNew}"]`);
  const step = () => document.querySelector<HTMLElement>("[data-tutorial-dock]");
  await act(async () =>
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <LabGame
            mode="frontier"
            facts={(store) => [
              {
                model: "GameRegistry",
                key: "0x3",
                value: wireRow({
                  ...store.require("GameRegistry", { game_id: 1 }),
                  end_at: "200000",
                  scheduled_end_at: "200000",
                }),
              },
              {
                model: "SliceRules",
                key: "0x100",
                value: wireRow({ ...store.require("SliceRules", { game_id: 1 }), day_unit_seconds: 3_600 }),
              },
            ]}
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
  await shownIn('[data-tutorial-dock="barracks"]');
  expect(news()).toBeNull();
  await act(async () => closeIn(step()!)!.click());
  await vi.waitFor(() => expect(news()).not.toBeNull());
  const realm = shownStore.require("Structure", { game_id: 1, entity_id: 7 });
  await act(async () =>
    shownStore.applyFacts([
      {
        model: "Structure",
        key: shownStore.wireKeyOf("Structure", { game_id: 1, entity_id: 7 })!,
        value: wireRow({ ...realm, base: { ...realm.base, level: RealmLevels.City } }),
      },
    ] as never),
  );
  expect([news() !== null, step()]).toEqual([true, null]);
  await act(async () => news()!.querySelector<HTMLButtonElement>(`button[aria-label="${wordTable.notNow}"]`)!.click());
  await shownIn('[data-tutorial-dock="city"]');
  expect(news()).toBeNull();
});

it.each([1920, 390])(
  "opens the real Deep race scenario on the Deep lesson at %d px with Research still waiting on Essence, tells each line once, and stays clear after reload",
  async (width) => {
    const { useOpeningStore } = await import("./opening/opening-store");
    viewport.set(width);
    localStorage.clear();
    const resetMemory = () =>
      useOpeningStore.setState({
        owner: null,
        loaded: false,
        status: "signed-out",
        reached: new Set(),
        seen: new Set(),
        unsent: { reached: new Set(), seen: new Set() },
        showing: null,
        confirmed: null,
        onDevice: false,
      });

    const mountRace = async () => {
      const scenario = raceScenario(false);
      scenario.store.setSnapshot({ gameId: 1, actor: scenario.player, timestamp: scenario.startsAt, complete: true });
      configManager.setActiveGame(1);
      configManager.setStore(scenario.store);
      setBlockTimestampSource(() => scenario.startsAt);
      pinChainTicks(scenario.startsAt);
      useAccountStore.setState({ account: { address: scenario.player } as never });
      await act(async () => root.render(null));
      await act(async () =>
        root.render(
          <MemoryRouter>
            <QueryClientProvider client={new QueryClient()}>
              <GameProvider
                value={{ store: scenario.store } as unknown as GameClientSetup}
                account={{ address: scenario.player } as never}
              >
                <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(scenario.store, 1)!} />
              </GameProvider>
            </QueryClientProvider>
          </MemoryRouter>,
        ),
      );
    };

    try {
      const { opensOn } = raceScenario(false);
      window.history.replaceState(null, "", `/g/0x1ab9/1/map?col=${opensOn.col}&row=${opensOn.row}`);
      window.dispatchEvent(new Event("urlChanged"));
      resetMemory();
      await mountRace();
      await shownIn('[data-tutorial-dock="deep"][data-tutorial-status="showing"]');

      const deepDock = document.querySelector<HTMLElement>(
        '[data-tutorial-dock="deep"][data-tutorial-status="showing"]',
      );
      expect(deepDock).not.toBeNull();
      expect(deepDock?.textContent).toContain("Hold sites to earn");
      const places = [...(host.querySelector('[aria-label="Places"]')?.querySelectorAll("button") ?? [])].map(
        (node) => node.getAttribute("aria-label") ?? node.textContent ?? "",
      );
      expect(places).toContain("Season");
      expect(places).not.toContain("Research");

      const told: string[] = [];
      for (let attempt = 0; attempt < 16; attempt += 1) {
        const dock = document.querySelector<HTMLElement>("[data-tutorial-dock]");
        if (!dock) break;
        told.push(dock.dataset.tutorialDock ?? "");
        await act(async () => closeIn(dock)!.click());
        await vi.waitFor(() =>
          expect(document.querySelector<HTMLElement>("[data-tutorial-dock]")?.dataset.tutorialDock).not.toBe(
            told.at(-1),
          ),
        );
      }
      expect(told[0]).toBe("deep");
      expect(told.length).toBeGreaterThanOrEqual(2);
      expect(new Set(told).size).toBe(told.length);

      resetMemory();
      await mountRace();
      await openingLoaded();
      expect(document.querySelector("[data-tutorial-dock]")).toBeNull();
    } finally {
      localStorage.clear();
    }
  },
);

it("shows the Season Glory won inside the desktop Season button, nothing at zero, and on a phone on the Season page its tab opens, not in the top bar", async () => {
  const { formatShort, RESOURCE_PRECISION_BIGINT } = await import("@bibliothecadao/types");
  const scenario = raceScenario();

  viewport.set(1440);
  scenario.store.setSnapshot({ gameId: 1, actor: scenario.player, timestamp: scenario.startsAt, complete: true });
  configManager.setActiveGame(1);
  setActiveGame({ chainId: "0x1ab9", gameId: 1, name: "0x1ab9" });
  configManager.setStore(scenario.store);
  setBlockTimestampSource(() => scenario.startsAt);
  pinChainTicks(scenario.startsAt);
  useAccountStore.setState({ account: { address: scenario.player } as never });

  window.history.replaceState(null, "", `/g/0x1ab9/1/map?col=${scenario.opensOn.col}&row=${scenario.opensOn.row}`);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <GameProvider
            value={{ store: scenario.store } as unknown as GameClientSetup}
            account={{ address: scenario.player } as never}
          >
            <FrontierHud seasonOver={SeasonOver} rules={readExpeditionRules(scenario.store, 1)!} />
          </GameProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );

  const desktopSeason = () =>
    host.querySelector<HTMLButtonElement>(`[aria-label="Places"] button[aria-label="${wordTable.seasonWord}"]`)!;
  expect(desktopSeason().querySelector("[data-glory-value]")?.textContent).toBe(formatShort(1250));
  expect(desktopSeason().textContent).toContain(wordTable.deep.glory(1250));

  const won = scenario.store.require("RaceMember", { game_id: 1, entity_id: 7n });
  const winGlory = (glory: bigint) =>
    act(async () =>
      scenario.store.applyFacts([
        { model: "RaceMember", key: scenario.store.wireKeyOf("RaceMember", won)!, value: wireFact({ ...won, glory }) },
      ] as never),
    );
  await winGlory(0n);
  expect(desktopSeason().getAttribute("data-glory")).toBeNull();
  expect(desktopSeason().textContent).toBe(wordTable.seasonWord);
  await winGlory(1250n * RESOURCE_PRECISION_BIGINT);
  expect(desktopSeason().getAttribute("data-glory")).toBe("true");

  await act(async () => desktopSeason().click());
  expect(host.querySelector(SEASON_PAGE)).not.toBeNull();
  await act(async () => desktopSeason().click());
  expect(host.querySelector(SEASON_PAGE)).toBeNull();

  await act(async () => viewport.set(390));
  expect(host.querySelector("[data-hud-menu]")).not.toBeNull();
  expect(host.querySelector("[data-glory]")).toBeNull();
  const phoneSeasonTab = host.querySelector<HTMLButtonElement>(
    `[aria-label="Places"] button[aria-label="${wordTable.seasonWord}"]`,
  )!;
  await act(async () => phoneSeasonTab.click());
  expect(host.querySelector(`section[aria-label="${wordTable.seasonBoard.phoneTitle}"]`)).not.toBeNull();
  expect(host.querySelector("[data-season-board] .ui-table-row[data-own] [data-glory]")?.textContent).toBe("1,250");
});
