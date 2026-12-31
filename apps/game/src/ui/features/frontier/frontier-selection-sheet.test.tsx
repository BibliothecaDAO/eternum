import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/sync/action-outcome", async (original) => ({
  ...(await original<typeof import("@/sync/action-outcome")>()),
  untilApplied: async (sent: Promise<unknown>) => {
    await sent;
    return "0x1";
  },
}));

const { tiles } = vi.hoisted(() => ({
  tiles: {
    current: [] as {
      occupierType: number;
      occupierId?: number;
      occupierIsStructure?: boolean;
      hexCoords: { col: number; row: number; alt?: boolean };
    }[],
  },
}));
// The world's tiles at the hexes asked, as the spatial reader answers: none once nothing is selected.
vi.mock("@/hooks/use-world-spatial-tiles", () => ({
  useWorldSpatialTiles: (hexes: Array<{ col: number; row: number }>) =>
    tiles.current.filter((tile) =>
      hexes.some((hex) => hex.col === tile.hexCoords.col && hex.row === tile.hexCoords.row),
    ),
}));
vi.mock("@/hooks/helpers/use-query", () => ({ useQuery: () => ({ isMapView: true }) }));
vi.mock("./build/build-sheet", () => ({ BuildSheet: () => null }));
vi.mock("./sites/map-site-card", () => ({ MapSiteCard: () => null, useSelectedMapSite: () => null }));
vi.mock("./upgrade/castle-upgrade", () => ({ CastleUpgrade: () => null, useKeepSelected: () => null }));
const { tapped } = vi.hoisted(() => ({
  tapped: { current: null as { category: number; innerCol: number; innerRow: number } | null },
}));
vi.mock("./research/selected-building", () => ({ useTappedBuilding: () => tapped.current }));
vi.mock("./building/building-card", () => ({
  BuildingCard: ({ building }: { building: { category: number } }) => <div data-building-card={building.category} />,
}));

import { GameProvider } from "@/hooks/context/game-context";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { campBeside, otherArmyAt, reloadSiteFacts, SITE, SITE_TILE } from "./sites/site-fixture";
import { attachMapSelectionPositions } from "@/hooks/store/map-selection";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useFoeBlockStore } from "@/three/map-plates/foe-block";
import {
  ActionPaths,
  ActionType,
  configManager,
  setBlockTimestampSource,
  setEntityNameLocalStorage,
} from "@bibliothecadao/eternum";
import { BEASTS, BiomeType, BuildingType, siteName, TileOccupier } from "@bibliothecadao/types";
import { transferArmies, TRANSFER_TAPPED } from "./army/transfer-fixture";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";
import { useMoveOnto } from "./sites/approach";
import { useSelectionCard } from "./frontier-selection-sheet";
import { words } from "@/ui/design-system/kit/words";

/** The selection's card as the HUD draws it. */
const FrontierSelectionSheet = (props: Parameters<typeof useSelectionCard>[0]) => (
  <>
    <DrawnSheet />
    {useSelectionCard(props)?.sheet}
  </>
);

afterEach(() => setBlockTimestampSource(null));

const sheetFor = (occupierType: number | null) => {
  const { store } = campBeside();
  useAccountStore.setState({ account: { address: "0x111" } as never });
  tiles.current =
    occupierType === null
      ? []
      : [
          {
            occupierType,
            occupierId: occupierType === TileOccupier.ExplorerKnightT1 ? 201 : 0,
            hexCoords: { col: 4, row: 5, alt: false },
          },
        ];
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
        <FrontierSelectionSheet realm={null} onResearch={() => undefined} />
      </GameProvider>,
    ),
  );
  const sheet = host.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null;
  act(() => root.unmount());
  useAccountStore.setState({ account: null });
  return sheet;
};

const clearedSite = (kind: "Camp" | "VeilBoss", { occupied, reload }: { occupied: boolean; reload: boolean }) => {
  const fixture = campBeside(kind);
  fixture.store.applyFacts([
    {
      model: "TileOccupancy",
      key: "0x90",
      value: { game_id: 1, ...SITE_TILE, entity_id: SITE, category: TileOccupier[kind], is_structure: true },
    },
  ]);
  fixture.store.applyFacts([
    {
      model: "ExpeditionSite",
      key: "0x72",
      value: {
        ...fixture.site,
        clear: {
          explorer_id: 201n,
          home_id: 7n,
          reward: { resource_type: 23, amount: 550_000_000_000n },
        },
      },
    },
    { model: "Structure", key: "0x71", value: null },
    { model: "Guard", key: "0x73", value: null },
    { model: "TileOccupancy", key: "0x90", value: null },
  ]);
  if (occupied)
    fixture.store.applyFacts([
      { model: "TileOccupancy", key: "0x75", value: null },
      {
        model: "TileOccupancy",
        key: "0x91",
        value: {
          game_id: 1,
          ...SITE_TILE,
          entity_id: 201,
          category: TileOccupier.ExplorerKnightT1,
          is_structure: false,
        },
      },
    ]);
  return reload ? reloadSiteFacts(fixture.store) : fixture.store;
};

describe("Frontier's selection sheet", () => {
  it.each([false, true])(
    "opens the player's Outpost on what it draws from and the army beside it, whose row opens its reinforcement (reload: %s)",
    async (reload) => {
      const store = clearedSite("VeilBoss", { occupied: false, reload });
      tiles.current = [];
      useAccountStore.setState({ account: { address: "0x111" } as never });
      useUIStore.getState().setMapLayer(false);
      useUIStore.getState().selectOnMap({ kind: "hex", hex: SITE_TILE });
      const host = document.createElement("div");
      const root = createRoot(host);
      try {
        await act(async () =>
          root.render(
            <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
              <FrontierSelectionSheet realm={null} onResearch={() => undefined} />
            </GameProvider>,
          ),
        );
        const sheet = host.querySelector("[data-kit-sheet]")!;
        expect(sheet.getAttribute("aria-label")).toBe(words.supplyPost.title);
        expect(seenText(sheet).startsWith(words.supplyPost.title + words.supplyPost.drawsFrom)).toBe(true);
        expect(sheet.textContent).not.toContain(siteName(SITE));
        expect(sheet.textContent).toContain(words.supplyPost.drawsFrom);
        expect(sheet.textContent).toContain(words.supplyPost.beside(1));
        const army = store.entityOccupancy(1, 201)!;
        await act(async () => sheet.querySelector<HTMLButtonElement>("[data-supply-army]")!.click());
        expect(useUIStore.getState().mapSelection).toEqual({
          kind: "structure",
          entityId: SITE,
          tile: { col: army.col, row: army.row },
        });
      } finally {
        act(() => root.unmount());
        useUIStore.getState().selectOnMap(null);
        useAccountStore.setState({ account: null });
      }
    },
  );

  it.each([
    { between: "stays on its tile", moves: false, opens: undefined },
    { between: "picks another tile", moves: true, opens: words.supplyPost.title },
  ])("after an attack won on the map the player $between: the won tile opens $opens", async ({ moves, opens }) => {
    const store = clearedSite("VeilBoss", { occupied: false, reload: false });
    tiles.current = [];
    useAccountStore.setState({ account: { address: "0x111" } as never });
    useUIStore.getState().setMapLayer(false);
    const elsewhere = { ...SITE_TILE, col: SITE_TILE.col + 3 };
    const pick = (hex: typeof SITE_TILE) => act(async () => useUIStore.getState().selectOnMap({ kind: "hex", hex }));
    useUIStore.getState().selectOnMap({ kind: "hex", hex: elsewhere });
    const host = document.createElement("div");
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
            <FrontierSelectionSheet realm={null} onResearch={() => undefined} />
          </GameProvider>,
        ),
      );
      if (!moves) await pick(SITE_TILE);
      await act(async () => useFoeBlockStore.getState().fight(SITE));
      if (moves) await pick({ ...elsewhere, col: elsewhere.col + 1 });
      if (moves) await pick(SITE_TILE);
      expect(host.querySelector("[data-kit-sheet]")?.getAttribute("aria-label")).toBe(opens);
      expect(useFoeBlockStore.getState().foughtId).toBeNull();
    } finally {
      act(() => root.unmount());
      useUIStore.getState().selectOnMap(null);
      useAccountStore.setState({ account: null });
    }
  });

  it.each([
    { reload: false, occupied: false, foreign: false, renamed: false },
    { reload: true, occupied: false, foreign: false, renamed: false },
    { reload: true, occupied: false, foreign: false, renamed: true },
    { reload: false, occupied: true, foreign: true, renamed: false },
    { reload: true, occupied: true, foreign: true, renamed: false },
    { reload: true, occupied: true, foreign: true, renamed: true },
  ])(
    "opens the cleared receipt, named once by its site, after deletion (reload: $reload, army on it: $occupied, another player's: $foreign, renamed: $renamed)",
    async ({ reload, occupied, foreign, renamed }) => {
      // The army on the tile is the viewer's own, or, seen from another account, someone else's.
      const viewer = foreign ? "0x222" : "0x111";
      const store = clearedSite(foreign ? "Camp" : "VeilBoss", { occupied, reload });
      const expectedName = renamed ? "North Watch" : "";
      if (renamed) setEntityNameLocalStorage(SITE, expectedName);
      expect(store.get("Structure", { game_id: 1, entity_id: SITE })).toBeUndefined();
      expect(store.get("Guard", { game_id: 1, structure_id: SITE, slot: 0 })).toBeUndefined();
      expect(store.entityOccupancy(1, SITE)).toBeUndefined();
      if (occupied) expect(store.entityOccupancy(1, 201)).toMatchObject(SITE_TILE);
      tiles.current = occupied
        ? [
            {
              occupierType: TileOccupier.ExplorerKnightT1,
              occupierId: 201,
              occupierIsStructure: false,
              hexCoords: SITE_TILE,
            },
          ]
        : [];
      useAccountStore.setState({ account: { address: viewer } as never });
      useUIStore.getState().setMapLayer(false);
      useUIStore.getState().selectOnMap({ kind: "hex", hex: SITE_TILE });
      const host = document.createElement("div");
      const root = createRoot(host);
      try {
        await act(async () =>
          root.render(
            <GameProvider value={{ store } as never} account={{ address: viewer } as never}>
              <FrontierSelectionSheet realm={null} onResearch={() => undefined} />
            </GameProvider>,
          ),
        );
        const sheet = host.querySelector("[data-kit-sheet]")!;
        expect(sheet.getAttribute("aria-label")).toBe(foreign ? "1,498 Knights" : words.supplyPost.title);
        if (!foreign)
          expect(
            seenText(sheet).startsWith(`${words.supplyPost.title}${expectedName}${words.supplyPost.drawsFrom}`),
          ).toBe(true);
        if (renamed) expect(sheet.textContent!.split(expectedName).length - 1).toBe(1);
        expect(sheet.textContent).not.toContain(siteName(SITE));
        expect(host.textContent!.includes(words.siteCleared.cleared(BEASTS.golem.name))).toBe(foreign);
        expect(host.textContent!.includes(words.supplyPost.drawsFrom)).toBe(!foreign);
        const close = host.querySelector<HTMLButtonElement>('button[aria-label="Close"]');
        expect(close).not.toBeNull();
        await act(async () => close!.click());
        expect(host.querySelector("[data-kit-sheet]")).toBeNull();
        await act(async () => useUIStore.getState().selectOnMap({ kind: "hex", hex: SITE_TILE }));
        expect(host.querySelector("[data-kit-sheet]")?.getAttribute("aria-label")).toBe(
          foreign ? "1,498 Knights" : words.supplyPost.title,
        );
        expect(host.querySelector("[data-kit-sheet]")!.textContent).toContain(expectedName);
        if (foreign) expect(host.querySelector("[data-site-rewards]")?.textContent).toBe("550Labor");
      } finally {
        act(() => root.unmount());
        useUIStore.getState().selectOnMap(null);
        useAccountStore.setState({ account: null });
        tiles.current = [];
        localStorage.removeItem(`entity-name-${SITE}`);
      }
    },
  );

  it("reads the selected army's own order for the Move onto a beaten camp", async () => {
    const store = clearedSite("Camp", { occupied: false, reload: false });
    setBlockTimestampSource(() => 360);
    useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: SITE_TILE });
    useUIStore.getState().updateEntityActionActionPaths(
      new Map([
        [
          ActionPaths.posKey(SITE_TILE),
          [
            { hex: { col: 41, row: 2 }, actionType: ActionType.Move },
            { hex: SITE_TILE, actionType: ActionType.Move, biomeType: BiomeType.Grassland, staminaCost: 20 },
          ],
        ],
      ]),
    );
    const seen: unknown[] = [];
    const Probe = () => {
      seen.push(useMoveOnto(SITE_TILE)?.prices);
      return null;
    };
    const root = createRoot(document.createElement("div"));
    try {
      await act(async () =>
        root.render(
          <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
            <Probe />
          </GameProvider>,
        ),
      );
      expect(seen.at(-1)).toEqual([
        { of: "stamina", amount: 20 },
        { of: "wheat", amount: 29.96 },
      ]);
    } finally {
      act(() => root.unmount());
      useUIStore.getState().selectOnMap(null);
    }
  });

  // Owner, 28 October 2026: "when I click on a tile that was cleared but an army is standing on it, army panel must be
  // displayed not the cleared one".
  it("opens no card over the player's own army on a cleared camp; the clear's Feed link opens its receipt, never an Outpost", async () => {
    const store = clearedSite("Camp", { occupied: true, reload: false });
    tiles.current = [
      {
        occupierType: TileOccupier.ExplorerKnightT1,
        occupierId: 201,
        occupierIsStructure: false,
        hexCoords: SITE_TILE,
      },
    ];
    const giveBackPositions = attachMapSelectionPositions({
      army: (id) => (Number(id) === 201 ? { col: SITE_TILE.col, row: SITE_TILE.row, alt: false } : undefined),
      structure: () => undefined,
    });
    useAccountStore.setState({ account: { address: "0x111" } as never });
    useUIStore.getState().setMapLayer(false);
    const host = document.createElement("div");
    const root = createRoot(host);
    try {
      await act(async () =>
        root.render(
          <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
            <FrontierSelectionSheet realm={null} onResearch={() => undefined} />
          </GameProvider>,
        ),
      );
      // The map's tap on the army: the army selected where it stands, its tile the cleared site's.
      await act(async () => useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: "own" }));
      expect(useUIStore.getState().selectedHex).toEqual({ col: SITE_TILE.col, row: SITE_TILE.row });
      expect(host.querySelector("[data-kit-sheet]")).toBeNull();
      // The clear's row in the Feed selects the tile itself, as every match link does (openOnMap's "tile").
      await act(async () => useUIStore.getState().selectOnMap({ kind: "hex", hex: SITE_TILE }));
      expect(host.querySelector("[data-kit-sheet]")?.getAttribute("aria-label")).toBe(words.siteCleared.reward);
      expect(host.querySelector("[data-site-rewards]")?.textContent).toBe("550Labor");
      expect(host.textContent).not.toContain(words.supplyPost.drawsFrom);
    } finally {
      act(() => root.unmount());
      giveBackPositions();
      useUIStore.getState().selectOnMap(null);
      useAccountStore.setState({ account: null });
      tiles.current = [];
    }
  });

  it("opens a Frontier card for a spire, and nothing for a tile without one", () => {
    useUIStore.getState().selectOnMap({ kind: "hex", hex: { col: 4, row: 5 } });
    expect(sheetFor(TileOccupier.Spire)).toBe("Spire");
    // An empty tile, an unrevealed one, or an army the dock already shows: no card, and never the old inspector.
    expect(sheetFor(TileOccupier.None)).toBeNull();
    expect(sheetFor(null)).toBeNull();
    expect(sheetFor(TileOccupier.ExplorerKnightT1)).toBeNull();
    useUIStore.getState().selectOnMap(null);
  });

  it("opens the unified read-only Army panel for another player's army even when Battle is disabled, and offers Attack only when actionable", () => {
    const enemySheet = (battle: boolean) => {
      const { store } = campBeside();
      otherArmyAt(store, 4, 5);
      const enabled = configManager.isCommandEnabled.bind(configManager);
      const spy = vi
        .spyOn(configManager, "isCommandEnabled")
        .mockImplementation((command) => (command === "Battle" ? battle : enabled(command)));
      tiles.current = [{ occupierType: TileOccupier.ExplorerKnightT1, occupierId: 301, hexCoords: { col: 4, row: 5 } }];
      useUIStore.getState().selectOnMap({ kind: "hex", hex: { col: 4, row: 5 } });
      const host = document.createElement("div");
      const root = createRoot(host);
      act(() =>
        root.render(
          <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
            <FrontierSelectionSheet realm={null} onResearch={() => undefined} />
          </GameProvider>,
        ),
      );
      const sheet = host.querySelector("[data-kit-sheet]")?.getAttribute("aria-label") ?? null;
      const hasOwner = host.querySelector("[data-army-owner]") !== null;
      const hasAttack = buttonSeen(host, words.attack) !== undefined;
      act(() => root.unmount());
      spy.mockRestore();
      useUIStore.getState().selectOnMap(null);
      tiles.current = [];
      return { sheet, hasOwner, hasAttack };
    };

    expect(enemySheet(false)).toEqual({ sheet: "300 Knights", hasOwner: true, hasAttack: false });
    expect(enemySheet(true)).toEqual({ sheet: "300 Knights", hasOwner: true, hasAttack: false });
  });
});

it("the map's actual transfer selection shows the survivor before the player confirms", async () => {
  const store = transferArmies(2, 0);
  useAccountStore.setState({ account: { address: "0x111" } as never });
  tiles.current = [];
  useUIStore.getState().selectOnMap({ kind: "army", entityId: 201, tile: TRANSFER_TAPPED });
  const swap = vi.fn().mockResolvedValue({ transaction_hash: "0x1" });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    act(() =>
      root.render(
        <GameProvider
          value={{ store, systemCalls: { explorer_explorer_swap: swap } } as never}
          account={{ address: "0x111" } as never}
        >
          <FrontierSelectionSheet
            realm={store.require("Structure", { game_id: 1, entity_id: 7 })}
            onResearch={() => undefined}
          />
          <DrawnSheet />
        </GameProvider>,
      ),
    );
    expect(host.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe(words.transferTroops.title);
    const expectMergePreview = () => {
      expect(host.querySelector('[data-transfer-loadout="ends"]')?.textContent).toContain(
        words.transferTroops.stamina(2),
      );
      expect(host.querySelector("s")).toBeNull();
      const bar = store.require("SliceRules", { game_id: 1 }).troop_stamina_config.stamina_knight_max;
      expect(host.textContent).toContain(`100/${bar}→7`);
    };
    expectMergePreview();
    expect(swap).not.toHaveBeenCalled();
    const confirm = [...host.querySelectorAll("button")].find(
      (button) => button.textContent === words.transferTroops.merge,
    )!;
    await act(async () => confirm.click());
    expect(swap).not.toHaveBeenCalled();
    const dialog = host.querySelector('[role="alertdialog"]');
    expect(dialog?.getAttribute("aria-label")).toBe(words.transferTroops.mergeQuestion(600, "500 Knights"));
    const final = dialog!.querySelector<HTMLButtonElement>("button:last-child")!;
    await act(async () => final.click());
    expect(swap).toHaveBeenCalledWith(
      expect.objectContaining({ from_explorer_id: 201, to_explorer_id: 202, count: 600_000_000_000 }),
    );
  } finally {
    act(() => root.unmount());
    host.remove();
    useUIStore.getState().selectOnMap(null);
    useAccountStore.setState({ account: null });
  }
});

it("opens a building tapped on the realm's board as its own card, never the Research page", () => {
  const { store } = campBeside();
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  tapped.current = { category: BuildingType.ResourceWheat, innerCol: 11, innerRow: 10 };
  const onResearch = vi.fn();
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider value={{ store } as never} account={{ address: "0x111" } as never}>
        <FrontierSelectionSheet realm={realm} onResearch={onResearch} />
      </GameProvider>,
    ),
  );
  expect(host.querySelector("[data-building-card]")?.getAttribute("data-building-card")).toBe(
    String(BuildingType.ResourceWheat),
  );
  expect(onResearch).not.toHaveBeenCalled();
  const first = host.querySelector("[data-building-card]");
  act(() => useUIStore.getState().setSelectedBuildingHex({ structureId: 7, innerCol: 12, innerRow: 10 }));
  const next = host.querySelector("[data-building-card]");
  expect(next?.getAttribute("data-building-card")).toBe(String(BuildingType.ResourceWheat));
  expect(next).not.toBe(first);
  act(() => root.unmount());
  useUIStore.getState().setSelectedBuildingHex(null);
  tapped.current = null;
});
