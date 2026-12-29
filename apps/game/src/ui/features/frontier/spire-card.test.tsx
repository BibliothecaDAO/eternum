import { holdOnce } from "@/hooks/store/use-actions-in-flight";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { spatialTiles, waitForAction } = vi.hoisted(() => ({
  spatialTiles: {
    current: [] as { occupierType: number; occupierId: number; hexCoords: { col: number; row: number } }[],
  },
  waitForAction: vi.fn<() => Promise<{ hash: string; block: number; status: string; revertReason?: string }>>(() =>
    Promise.resolve({ hash: "0x1", block: 9, status: "SUCCEEDED" }),
  ),
}));
vi.mock("@/hooks/use-world-spatial-tiles", () => ({
  useWorldSpatialTiles: (hexes: { col: number; row: number }[]) =>
    spatialTiles.current.filter((tile) =>
      hexes.some((hex) => hex.col === tile.hexCoords.col && hex.row === tile.hexCoords.row),
    ),
}));
vi.mock("@/hooks/helpers/use-query", () => ({ useQuery: () => ({ isMapView: true }) }));
vi.mock("./build/build-sheet", () => ({ BuildSheet: () => null }));
vi.mock("./upgrade/castle-upgrade", () => ({ CastleUpgrade: () => null, useKeepSelected: () => null }));
vi.mock("./research/selected-building", () => ({ useTappedBuilding: () => null }));
// The order's outcome, as the game client reports it once the chain applies it.
vi.mock("@/sync/active-game-client", async (original) => ({
  ...(await original<typeof import("@/sync/active-game-client")>()),
  requireActiveGameClient: () => ({
    waitForAction: () => waitForAction(),
  }),
}));

import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import {
  expeditionDayEndsAt,
  expeditionSpireAt,
  expeditionSpires,
  armyRealmSpire,
  setBlockTimestampSource,
} from "@bibliothecadao/eternum";
import { sharedWords, aspectName, layerName, StructureType, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { nativeResearchConstants } from "@bibliothecadao/eternum/game-client";
import { DrawnSheet } from "@/testing/frontier/drawn-sheet";
import { attachMapSelectionPositions } from "@/hooks/store/map-selection";
import { useArmyPanelOpens } from "./army/army-opens";
import { FrontierArmy } from "./army/frontier-army";
import { screen } from "@/testing/screen";
import { PLACE_VIEW_REQUEST_EVENT } from "@/three/scenes/worldmap-place-request";
import { useSelectionCard } from "./frontier-selection-sheet";
import { useOnePanel, useOrderSettledReturnsToTheArmy } from "./hud/one-panel";
import { DrawnArmyKey } from "@/testing/frontier/drawn-army-key";
import { hudLook } from "@/three/ui/hud-look";
import { useEnterOnTheMap } from "@/ui/features/frontier/army/army-way-down";
import { words } from "@/ui/design-system/kit/words";
import { deepSpireScenario } from "@/lab/game/deep-scenario";
import { wire } from "@/testing/frontier/facts";
import { researchedFact, spireLoreFact } from "@/ui/features/frontier/research/research-fixture";
import { SPIRE_ARMY, SPIRE_DAY_NOW, discoveredSpireDay, spireDay as spireFixture } from "./spire-fixture";

const ARMY = SPIRE_ARMY;
const NOW = SPIRE_DAY_NOW;

/** The fixture's day, read at its second as the HUD reads the clock. */
const spireDay = (options?: Parameters<typeof spireFixture>[0]) => {
  const day = spireFixture(options);
  setBlockTimestampSource(() => NOW);
  useBlockTimestampStore.setState({ currentBlockTimestamp: NOW, currentDefaultTick: NOW });
  return day;
};

const LOOK = hudLook("frontier", false);

const renderHud = (store: ReturnType<typeof spireDay>["store"], viewer = "0x111") => {
  useAccountStore.setState({ account: { address: viewer } as never });
  const enter = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
  const research = vi.fn();
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const Hud = () => {
    useEnterOnTheMap(
      useUIStore((state) => state.entityActions.selectedEntityId),
      LOOK,
    );
    return (
      useSelectionCard({ realm, onResearch: research })?.sheet ?? (
        <FrontierArmy realm={realm} onClose={() => undefined} />
      )
    );
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider
        value={{ store, systemCalls: { enter_depth: enter } } as never}
        account={{ address: viewer } as never}
      >
        <DrawnSheet />
        <DrawnArmyKey />
        <Hud />
      </GameProvider>,
    ),
  );
  const wayDown = () => host.querySelector<HTMLElement>("[data-on-the-map] [data-way-down]");
  const sheet = () => host.querySelector("[data-kit-sheet]");
  /** Each depth the card lists: its name, its line (the cost, or why not) and whether Enter takes it. */
  const depths = () =>
    [...host.querySelectorAll<HTMLElement>("[data-spire-depth]")].map((row) => ({
      depth: row.dataset.spireDepth,
      line: row.dataset.spireWhy,
      enabled:
        host.querySelector<HTMLButtonElement>(`button[aria-label="${words.spire.enterLayer(row.dataset.spireDepth!)}"]`)
          ?.disabled === false,
    }));
  const press = async (label: string) => {
    const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    expect(button?.style.pointerEvents, label).toBe("auto");
    await act(async () => button!.click());
  };
  const answered = () => act(async () => vi.advanceTimersByTime(500));
  return { answered, host, wayDown, sheet, depths, press, enter, research, unmount: () => act(() => root.unmount()) };
};

/** A tap on the spire with the army selected: the map keeps the army and selects the spire's tile for it. */
const tapSpireWithArmy = (spire: { col: number; row: number }) =>
  act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: ARMY, tile: spire }));

beforeEach(() => {
  screen(true);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  spatialTiles.current = [];
  waitForAction.mockReset();
  waitForAction.mockResolvedValue({ hash: "0x1", block: 9, status: "SUCCEEDED" });
  vi.restoreAllMocks();
  useUIStore.getState().selectOnMap(null);
  useAccountStore.setState({ account: null });
  setBlockTimestampSource(null);
});

describe("a realm's spire, from the player's path", () => {
  const renderLayoutHud = (store: ReturnType<typeof spireDay>["store"], layout: "desktop" | "phone") => {
    useAccountStore.setState({ account: { address: "0x111" } as never });
    const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
    const giveBack = attachMapSelectionPositions({
      army: (id) => {
        const tile = store.entityOccupancy(1, Number(id));
        return tile && { col: tile.col, row: tile.row, alt: false };
      },
      structure: () => undefined,
    });
    useUIStore.getState().setMapLayer(false);
    const Hud = () => {
      const card = useSelectionCard({ realm, onResearch: () => undefined });
      const { surface, showsCard } = useOnePanel(card?.key ?? null, layout === "phone");
      const selected = useUIStore((state) => state.entityActions.selectedEntityId);
      const armyPanel = selected === ARMY && !showsCard && !surface;
      return (
        <>
          {surface && <section data-kit-sheet aria-label={surface} />}
          {armyPanel && <section data-kit-sheet aria-label="army" />}
          {showsCard && card?.sheet}
        </>
      );
    };
    const host = document.createElement("div");
    const root = createRoot(host);
    act(() =>
      root.render(
        <GameProvider value={{ store, systemCalls: {} } as never} account={{ address: "0x111" } as never}>
          <Hud />
        </GameProvider>,
      ),
    );
    const sheets = () =>
      [...host.querySelectorAll("[data-kit-sheet]")].map((sheet) => sheet.getAttribute("aria-label"));
    const press = (label: string) =>
      act(() =>
        [...host.querySelectorAll<HTMLButtonElement>("button")]
          .find((button) => button.getAttribute("aria-label") === label || button.textContent === label)!
          .click(),
      );
    return {
      host,
      sheets,
      press,
      unmount: () => {
        act(() => root.unmount());
        giveBack();
      },
    };
  };

  /** The camp the army cleared, on the tile it stands on: the site's row with its receipt, as clear_site leaves it. */
  const clearedCampUnder = (store: ReturnType<typeof spireDay>["store"], tile: { col: number; row: number }) =>
    store.applyFacts([
      {
        model: "ExpeditionSite",
        key: "0x1ab96",
        value: {
          game_id: 1,
          entity_id: 711,
          category: StructureType.Camp,
          initial_guard_count: 1_600n * RESOURCE_PRECISION_BIGINT,
          alt: false,
          ...tile,
          clear: { explorer_id: BigInt(ARMY), home_id: 7n, reward: null },
        },
      },
    ] as never);

  // Owner, 28 October 2026 (brief item 2): tapping a tile with his army on it selects the army, whatever site is under
  // it. The army's panel shows; its spire's card opens from Spire on that panel, and the receipt from the clear's Feed row.
  describe.each(["desktop", "phone"] as const)(
    "the selection matrix on a %s: the army's panel, whatever site is under it",
    (layout) => {
      const cells = [
        { under: "its spire", standing: "on" as const, cleared: false },
        { under: "the ground beside its spire", standing: "beside" as const, cleared: false },
        { under: "a cleared site", standing: "away" as const, cleared: true },
      ];
      for (const { under, standing, cleared } of cells)
        it(`shows the army's panel, and no site card, for the army on ${under}, tapped or picked from the dock`, () => {
          const { store, armyTile } = spireDay({ standing });
          if (cleared) clearedCampUnder(store, armyTile);
          const hud = renderLayoutHud(store, layout);
          try {
            // The map's tap on the army's tile: the army selected where it stands (a desktop's panel then lets go of the tile).
            act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: ARMY, tile: "own" }));
            expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);
            expect(hud.sheets()).toEqual(["army"]);
            // Picked from the dock, with no tile: the same panel.
            act(() => useUIStore.getState().selectOnMap(null));
            act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: ARMY, tile: null }));
            expect(hud.sheets()).toEqual(["army"]);
          } finally {
            hud.unmount();
          }
        });
    },
  );
});

describe("discovered expedition Spires", () => {
  it.each([0, 1] as const)("offers only the next layer from a discovered layer %i Spire", async (depth) => {
    const { store, spire } = discoveredSpireDay(depth);
    const portal = store.get("TileOccupancy", { game_id: 1, alt: false, ...spire })!;
    spatialTiles.current = [{ occupierType: portal.category, occupierId: Number(portal.entity_id), hexCoords: spire }];
    setBlockTimestampSource(() => NOW);
    useBlockTimestampStore.setState({ currentBlockTimestamp: NOW, currentDefaultTick: NOW });
    const hud = renderHud(store);
    try {
      const title = depth === 0 ? "Veil" : "Hollow";
      tapSpireWithArmy(spire);
      expect(hud.depths()).toEqual([expect.objectContaining({ depth: title, enabled: true })]);
      expect(hud.wayDown()).toBeNull();
      await hud.press(words.close);
      expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);
      expect(hud.wayDown()?.dataset.wayDown).toBe(title);
      expect(hud.wayDown()?.textContent).toBe(words.spire.cannotComeBack);
      expect(armyRealmSpire(store, 1, ARMY, NOW)).toMatchObject({ ...spire, targetDepth: depth + 1 });
      await hud.press(words.spire.enterLayer(title));
      expect(hud.enter).not.toHaveBeenCalled();
      await hud.answered();
      let release!: () => void;
      const waiting = new Promise<void>((resolve) => {
        release = resolve;
      });
      act(() => {
        void holdOnce("army", ARMY, { order: "empower" }, () => waiting);
      });
      const crossing = hud.host.querySelector<HTMLButtonElement>(
        `button[aria-label="${words.spire.enterLayer(title)}"]`,
      )!;
      expect(crossing.disabled).toBe(true);
      expect(crossing.textContent).toContain(words.spire.enterLayer(title));
      await act(async () => release());
      await hud.press(words.spire.enterLayer(title));
      expect(hud.enter).toHaveBeenCalledTimes(1);
      expect(hud.enter).toHaveBeenCalledWith(expect.objectContaining({ explorerId: ARMY, depth: depth + 1 }));
    } finally {
      hud.unmount();
    }
  });

  it("does not invent a portal before discovery or carry it into tomorrow", () => {
    const { store, rules } = discoveredSpireDay();
    const leadingTo = (at = NOW) => expeditionSpires(store, 1, at).map(({ targetDepth }) => targetDepth);
    const [lit] = expeditionSpires(store, 1, NOW);
    expect(leadingTo()).toEqual([1, 3]);
    expect(expeditionSpireAt(store, 1, lit!, NOW, null)).toEqual(lit);
    expect(expeditionSpireAt(store, 1, { col: lit!.col + 1, row: lit!.row }, NOW, null)).toBeUndefined();
    expect(leadingTo(expeditionDayEndsAt(rules, NOW))).toEqual([3]);
    expect(expeditionSpireAt(store, 1, lit!, expeditionDayEndsAt(rules, NOW), null)).toBeUndefined();
    const discovered = [...store.rows("ExpeditionSpire")][0]!;
    store.applyFacts([{ model: "ExpeditionSpire", key: store.wireKeyOf("ExpeditionSpire", discovered)!, value: null }]);
    expect(leadingTo()).toEqual([3]);
    expect(expeditionSpireAt(store, 1, lit!, NOW, null)).toBeUndefined();
    expect(armyRealmSpire(store, 1, ARMY, NOW)).toBeNull();
  });
});

it("answers the Hollow's shared Spire with the viewer's own realm, and only for a realm that knows Spire lore", () => {
  const { store, startsAt, opensOn } = deepSpireScenario("grown");
  const own = store.require("Structure", { game_id: 1, entity_id: 7 });
  store.applyFacts([spireLoreFact(9)] as never);
  const realmAt = (viewer: bigint) => expeditionSpireAt(store, 1, opensOn, startsAt, viewer)?.realm.entity_id;
  expect(realmAt(0x111n)).toBe(own.entity_id);
  expect(realmAt(0x222n)).toBe(9n);
  expect(expeditionSpireAt(store, 1, opensOn, startsAt, null)?.targetDepth).toBe(3);
  expect(expeditionSpireAt(store, 1, { ...opensOn, col: opensOn.col + 1 }, startsAt, null)).toBeUndefined();
  store.applyFacts([researchedFact(nativeResearchConstants.LORE_RESEARCH, 0)] as never);
  expect(realmAt(0x111n)).toBe(9n);
});

it.each(["grown", "unopened", "settling"] as const)("sends Enter to the Deep when the day is %s", async (variant) => {
  const { store, startsAt, opensOn } = deepSpireScenario(variant);
  const { tick_config } = store.require("SliceRules", { game_id: 1 });
  const now = startsAt + Number(tick_config.armies_tick_in_seconds);
  setBlockTimestampSource(() => now);
  useBlockTimestampStore.setState({ currentBlockTimestamp: now, currentDefaultTick: now });
  const hud = renderHud(store);
  try {
    tapSpireWithArmy(opensOn);
    const depth = layerName(3);
    expect(hud.depths()).toEqual([
      {
        depth,
        line: variant === "grown" ? words.deep.wayDownOpen : words.deep.spireSettling,

        enabled: true,
      },
    ]);
    const aspect = store.require("HomeAspect", { game_id: 1, home: 7 }).aspect;
    const gateLine = words.deep.landing(aspectName(aspect));
    if (variant === "unopened") expect(hud.host.textContent).not.toContain(gateLine);
    else expect(hud.host.textContent).toContain(gateLine);
    await hud.press(words.spire.enterLayer(depth));
    expect(hud.enter).not.toHaveBeenCalled();
    await hud.answered();
    await hud.press(words.spire.enterLayer(depth));
    expect(hud.enter).toHaveBeenCalledOnce();
    expect(hud.enter).toHaveBeenCalledWith(expect.objectContaining({ explorerId: ARMY, depth: 3 }));
  } finally {
    hud.unmount();
  }
});

it("keeps the way down closed until the Aspect's Deep Shadow of the day is beaten, then opens it", () => {
  const { store, startsAt, opensOn } = deepSpireScenario("grown");
  const { tick_config } = store.require("SliceRules", { game_id: 1 });
  const now = startsAt + Number(tick_config.armies_tick_in_seconds);
  setBlockTimestampSource(() => now);
  useBlockTimestampStore.setState({ currentBlockTimestamp: now, currentDefaultTick: now });
  const beaten = store.require("DeepShadow", { game_id: 1, aspect: 1, day: 1n });
  const key = store.wireKeyOf("DeepShadow", beaten)!;
  const hud = renderHud(store);
  const closed = [{ depth: layerName(3), line: words.deep.wayDownClosed, enabled: false }];
  try {
    act(() => store.applyFacts([{ model: "DeepShadow", key, value: wire({ ...beaten, beaten: false }) }]));
    tapSpireWithArmy(opensOn);
    expect(hud.depths()).toEqual(closed);
    act(() => store.applyFacts([{ model: "DeepShadow", key, value: null }]));
    expect(hud.depths()).toEqual(closed);
    act(() => store.applyFacts([{ model: "DeepShadow", key, value: wire(beaten) }]));
    expect(hud.depths()).toEqual([{ depth: layerName(3), line: words.deep.wayDownOpen, enabled: true }]);
  } finally {
    hud.unmount();
  }
});

it("offers the way down on the map only while it is open", () => {
  const { store, startsAt } = deepSpireScenario("grown");
  const { tick_config } = store.require("SliceRules", { game_id: 1 });
  const now = startsAt + Number(tick_config.armies_tick_in_seconds);
  setBlockTimestampSource(() => now);
  useBlockTimestampStore.setState({ currentBlockTimestamp: now, currentDefaultTick: now });
  const beaten = store.require("DeepShadow", { game_id: 1, aspect: 1, day: 1n });
  const key = store.wireKeyOf("DeepShadow", beaten)!;
  const hud = renderHud(store);
  try {
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: ARMY, tile: null }));
    expect(hud.wayDown()?.dataset.wayDown).toBe(layerName(3));
    act(() => store.applyFacts([{ model: "DeepShadow", key, value: wire({ ...beaten, beaten: false }) }]));
    expect(hud.wayDown()).toBeNull();
    expect(hud.host.querySelector(`button[aria-label="${words.spire.show}"]`)).toBeNull();
  } finally {
    hud.unmount();
  }
});

it("never enters on a press meant for Show Spire, the army just come beside it", async () => {
  const { store, spire } = discoveredSpireDay(0);
  setBlockTimestampSource(() => NOW);
  useBlockTimestampStore.setState({ currentBlockTimestamp: NOW, currentDefaultTick: NOW });
  const beside = store.entityOccupancy(1, ARMY)!;
  const standAt = (hex: { col: number; row: number }, key: string) =>
    store.applyFacts([
      { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", store.entityOccupancy(1, ARMY)!)!, value: null },
      { model: "TileOccupancy", key, value: wire({ ...beside, ...hex }) },
    ] as never);
  standAt({ col: spire.col + 3, row: spire.row }, "0x5f3a");
  const hud = renderHud(store);
  try {
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: ARMY, tile: null }));
    await hud.answered();
    act(() => standAt({ col: beside.col, row: beside.row }, "0x5f3b"));
    await hud.press(words.spire.enterLayer(layerName(1)));
    expect(hud.enter).not.toHaveBeenCalled();
    await hud.answered();
    await hud.press(words.spire.enterLayer(layerName(1)));
    expect(hud.enter).toHaveBeenCalledOnce();
  } finally {
    hud.unmount();
  }
});

it("shows an army away from its Spire where it stands, and keeps the army picked", async () => {
  const { store, spire } = discoveredSpireDay(0);
  const occupancy = store.entityOccupancy(1, ARMY)!;
  store.applyFacts([
    { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", occupancy)!, value: null },
    { model: "TileOccupancy", key: "0x5f3a", value: wire({ ...occupancy, col: spire.col + 3, row: spire.row }) },
  ] as never);
  setBlockTimestampSource(() => NOW);
  useBlockTimestampStore.setState({ currentBlockTimestamp: NOW, currentDefaultTick: NOW });
  const hud = renderHud(store);
  const shown = vi.fn();
  const heard = (event: Event) => shown((event as CustomEvent).detail);
  window.addEventListener(PLACE_VIEW_REQUEST_EVENT, heard);
  try {
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: ARMY, tile: null }));
    expect(hud.wayDown()).toBeNull();
    await hud.press(words.spire.show);
    expect(shown.mock.calls).toEqual([[{ places: [{ col: spire.col, row: spire.row }], staysWhenInSight: false }]]);
    expect(useUIStore.getState().entityActions.selectedEntityId).toBe(ARMY);
    expect(hud.enter).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener(PLACE_VIEW_REQUEST_EVENT, heard);
    hud.unmount();
  }
});

it("renders the Deep row as syncing when the next day arrives before the clock turns", () => {
  const { store, startsAt, opensOn } = deepSpireScenario("grown");
  store.applyFacts([
    { model: "DeepDay", key: "0xdee13", value: wire({ game_id: 1, day: 2n, size: 3, points: [1, 2, 3, 0] }) },
  ]);
  setBlockTimestampSource(() => startsAt);
  useBlockTimestampStore.setState({ currentBlockTimestamp: startsAt, currentDefaultTick: startsAt });
  const hud = renderHud(store);
  try {
    tapSpireWithArmy(opensOn);
    expect(hud.depths()).toEqual([{ depth: layerName(3), line: words.deep.syncing, enabled: false }]);
  } finally {
    hud.unmount();
  }
});

it("surfaces the settling refusal inside the Spire card and keeps it open for retry", async () => {
  const { store, startsAt, opensOn } = deepSpireScenario("settling");
  const { tick_config } = store.require("SliceRules", { game_id: 1 });
  const now = startsAt + Number(tick_config.armies_tick_in_seconds);
  setBlockTimestampSource(() => now);
  useBlockTimestampStore.setState({ currentBlockTimestamp: now, currentDefaultTick: now });
  waitForAction.mockResolvedValueOnce({
    hash: "0x1",
    block: 9,
    status: "REJECTED",
    revertReason: "Deep is settling, try again",
  });
  useAccountStore.setState({ account: { address: "0x111" } as never });
  const enter = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const Hud = () => {
    const card = useSelectionCard({ realm, onResearch: () => undefined });
    const { surface, openSurface, showsCard } = useOnePanel(card?.key ?? null, false);
    const { returnTo } = useArmyPanelOpens(realm, () => openSurface("army"));
    useOrderSettledReturnsToTheArmy(card?.key ?? null, returnTo);
    return (
      <>
        {surface && <section data-kit-sheet aria-label={surface} />}
        {showsCard && card?.sheet}
      </>
    );
  };
  const host = document.createElement("div");
  const root = createRoot(host);
  const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    act(() =>
      root.render(
        <GameProvider
          value={{ store, systemCalls: { enter_depth: enter } } as never}
          account={{ address: "0x111" } as never}
        >
          <DrawnSheet />
          <Hud />
        </GameProvider>,
      ),
    );
    act(() => useUIStore.getState().selectOnMap({ kind: "army", entityId: ARMY, tile: null }));
    tapSpireWithArmy(opensOn);
    const enterButton = () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${words.spire.enterLayer(layerName(3))}"]`);
    expect(enterButton()).not.toBeNull();
    await act(async () => vi.advanceTimersByTime(500));
    await act(async () => enterButton()!.click());
    expect([...host.querySelectorAll("[data-kit-sheet]")].map((sheet) => sheet.getAttribute("aria-label"))).toEqual([
      words.spire.leadsTo(layerName(3)),
    ]);
    expect(host.querySelector('[role="alert"]')?.textContent).toBe(sharedWords.revert.deepSettling);
    expect(enterButton()?.disabled).toBe(false);
    expect(errorSpy).toHaveBeenCalledTimes(1);
  } finally {
    act(() => root.unmount());
  }
});
