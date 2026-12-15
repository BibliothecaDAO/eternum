import {
  Scene,
  Group,
  ImageLoader,
  InstancedMesh,
  Mesh,
  BoxGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { load, models, mode, beastTroops, clock, publish, viewer } = vi.hoisted(() => ({
  mode: { id: "frontier" },
  load: vi.fn(),
  models: [] as Array<{
    name: string;
    scene: string;
    count: number;
    setCount: (count: number) => void;
    group: { parent: unknown };
  }>,
  beastTroops: new Map<number, bigint>(),
  clock: { tick: 0 as number | undefined, day: 86_400 },
  publish: vi.fn(),
  viewer: { address: 0x111n as bigint | undefined },
}));
vi.mock("@/hooks/store/use-account-store", () => ({
  accountAddress: () => viewer.address,
  useAccountStore: { getState: () => ({ account: viewer.address === undefined ? null : { address: viewer.address } }) },
}));
vi.mock("@/observability/map-selection", () => ({ publishMapSelection: publish }));
vi.mock("@bibliothecadao/eternum", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum")>()),
  readDefaultTick: () => clock.tick,
  readExpeditionRules: () => ({ dayUnitSeconds: clock.day }),
  mapDay: (_calendar: unknown, timestamp: number) => ({ index: Math.floor(timestamp / clock.day) }),
}));
vi.mock("@bibliothecadao/eternum/game-client", async (importOriginal) => {
  const original = await importOriginal<typeof import("@bibliothecadao/eternum/game-client")>();
  return {
    ...original,
    readDeepMap: (
      store: { testDeepSites?: boolean; get: (model: string, key: object) => unknown },
      now: number | undefined,
      gameId: number,
    ) => {
      if (now === undefined) return { status: "syncing" };
      if (!store.testDeepSites) return original.readDeepMap(store as never, now, gameId);
      const day = store.get("DeepDay", { game_id: gameId, day: 0n });
      return {
        status: day ? "ready" : "unopened",
        day,
        sites: deepSites.map(({ id, name }, index) => ({
          id: BigInt(10 + index),
          kind: id,
          name,
          ring: index === 0 ? 0 : 1,
          settled: true,
          beastTroops: beastTroops.get(10 + index) ?? 0n,
          aspect: 0,
          garrisons: [],
        })),
      };
    },
  };
});
vi.mock("@/config/game-modes", () => ({ getGameModeConfig: () => mode }));
vi.mock("@/three/map-layer", () => ({ activeMapLayer: () => false }));
vi.mock("@/ui/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/ui/config")>()),
  FELT_CENTER: () => 0,
}));
vi.mock("@/three/managers/instanced-model", () => ({
  default: class {
    group = new Group();
    count = 0;
    scene: string;
    constructor(
      gltf: { scene: { name: string } },
      _capacity: number,
      _raycast: boolean,
      public name: string,
    ) {
      this.scene = gltf.scene.name;
      models.push(this);
    }
    getCount = () => this.count;
    setCount = (count: number) => void (this.count = count);
    setMatrixAt = () => {};
    removeInstance = () => {};
    needsUpdate = () => {};
    dispose = () => {};
  },
}));

import { SEAT_COLOURS, SIDE_HEX, seatSide } from "@/tokens";
import { setActiveGame } from "@/runtime/world";
import { setOpenGameSeats } from "@/utils/entity-ownership";
import { overrideSpectateIntent } from "@/utils/spectator-session";
import {
  aspectName,
  aspects,
  beastModel,
  DEEP_BEASTS,
  deepSites,
  orders,
  ordersOfAspect,
  TileOccupier,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { configManager } from "@bibliothecadao/eternum";
import { deepGateTiles, nativeRuleConstants } from "@bibliothecadao/eternum/game-client";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { DeepLandmarkModel } from "../structures/deep-landmarks";
import { ORDER_STANDARD_NAME } from "../structures/order-standard";
import { RUIN_KIT_PATHS } from "../structures/ruin-kit";
import { FRONTIER_BEASTS, type FrontierSpecies } from "../structures/frontier-beast";
import { riggedBeastHeight, riggedBeastRenderScale } from "../structures/rigged-beasts";
import { deepSitePlatePay } from "@/ui/features/frontier/deep/deep-site-faces";
import { beastMeaning } from "@/ui/design-system/domain-icon-meaning";
import { words } from "@/ui/design-system/kit/words";
import { getPlayerDisplayName } from "@/services/identity/player-profiles";
import { MapSiteManager } from "./map-site-manager";
import { PLATE_CLEARANCE } from "./structure-visible-presentation";
import { getWorldPositionForHex } from "../utils";
import { gltfLoader } from "../utils/gltf-loader";

beforeEach(() => {
  vi.spyOn(gltfLoader, "loadAsync").mockImplementation((path: string) => load(path));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const noGates = () => ({
  setLabel: vi.fn(),
  retainOnly: vi.fn(),
  dispose: vi.fn(),
  setHover: vi.fn(),
  clearHover: vi.fn(),
});

const tile = (col: number, occupierType: number) => ({
  hexCoords: { col, row: 0, alt: false },
  occupierType,
  occupierId: col,
});

const geometry = { ring_spacing: 6, growth: [100, 200], edge_rings: 1 };
const gateDay = { size: 1, points: [0, 1, 2, 3] };

describe("the empty realms on the map", () => {
  it("draws a fallen realm on each empty realm's tile, names it, and opens its plate under the pointer", () => {
    load.mockReturnValue(new Promise(() => {}));
    const tiles = [4, 9].map((col) => ({
      ...tile(col, TileOccupier.EmptyRealm),
      occupierId: 0,
      spatialId: `tile:0:${col}:0`,
    }));
    const projection = { getTiles: () => tiles, subscribeTiles: () => () => {} };
    const store = {
      absenceKnown: () => ({ known: true }),
      get: () => undefined,
      inGame: () => [],
      subscribe: () => () => {},
    };
    const plates = noGates();
    const manager = new MapSiteManager(
      new Scene(),
      new PerspectiveCamera(),
      projection as never,
      store as never,
      noGates() as never,
      noGates() as never,
      plates as never,
    );
    expect(load.mock.calls).toEqual([[RUIN_KIT_PATHS[0]]]);
    const labels = plates.setLabel.mock.calls.slice(-2).map(([label]) => label);
    expect(labels.map(({ plate }) => plate.name)).toEqual([words.emptyRealm.name, words.emptyRealm.name]);
    expect(labels.map(({ position }) => position.x)).toEqual(
      [4, 9].map((col) => getWorldPositionForHex({ col, row: 0 }).x),
    );
    manager.hover({ col: 9, row: 0 });
    expect(plates.setHover.mock.calls).toEqual([[labels[1].entityId]]);
    manager.destroy();
  });
});

describe("the Deep's sites on the map", () => {
  it("draws each site kind from its own landmark model, once per site", async () => {
    clock.tick = 100;
    beastTroops.clear();
    mode.id = "frontier";
    models.length = 0;
    load.mockReset();
    load.mockImplementation(siteOrBeastModelOfHeight(1.4));
    const tiles = deepSites.map((_, index) => tile(10 + index, TileOccupier.DeepSite));
    const projection = { getTiles: () => tiles, subscribeTiles: () => () => {} };
    const plates = { setLabel: vi.fn(), retainOnly: vi.fn(), dispose: vi.fn(), setHover: vi.fn(), clearHover: vi.fn() };
    const site = (key: { entity_id: number }) => ({ kind: deepSites[Number(key.entity_id) - 10]!.id });
    const store = {
      testDeepSites: true,
      absenceKnown: () => ({ unknown: "INCOMPLETE_SNAPSHOT" }),
      get: (model: string, key: { entity_id: number }) => (model === "DeepSite" ? site(key) : undefined),
      require: (_model: string, key: { entity_id: number }) => site(key),
      inGame: () => [],
      subscribe: () => () => {},
    };
    const manager = new MapSiteManager(
      new Scene(),
      new PerspectiveCamera(),
      projection as never,
      store as never,
      plates as never,
      noGates() as never,
      noGates() as never,
    );
    await vi.waitFor(() => expect(models.map(({ name }) => name).toSorted()).toEqual(ALL_KIND_NAMES));
    expect(models.map(({ count }) => count)).toEqual([1, 1, 1, 1]);
    expect(load).not.toHaveBeenCalled();
    manager.destroy();
  });

  it("stands each kind's beast alone on its site while it guards it, the altar's Basilisk on its own model, and gives the site its building back once armies hold it", async () => {
    mode.id = "frontier";
    clock.tick = 100;
    models.length = 0;
    load.mockReset();
    load.mockImplementation(siteOrBeastModelOfHeight(2));
    beastTroops.clear();
    deepSites.forEach((_, index) => beastTroops.set(10 + index, 5_000n));
    const core = 10 + deepSites.findIndex(({ key }) => key === "core");
    const altar = 10 + deepSites.findIndex(({ key }) => key === "altar");
    beastTroops.set(core, 0n);
    const tiles = deepSites.map((_, index) => tile(10 + index, TileOccupier.DeepSite));
    const projection = { getTiles: () => tiles, subscribeTiles: () => () => {} };
    const plates = { setLabel: vi.fn(), retainOnly: vi.fn(), dispose: vi.fn(), setHover: vi.fn(), clearHover: vi.fn() };
    const site = (key: { entity_id: number }) => ({ kind: deepSites[Number(key.entity_id) - 10]?.id });
    const listeners: Array<(changes: unknown[]) => void> = [];
    const store = {
      testDeepSites: true,
      absenceKnown: () => ({ unknown: "INCOMPLETE_SNAPSHOT" }),
      get: (model: string, key: { entity_id: number }) =>
        model === "DeepSite" && site(key).kind !== undefined ? site(key) : undefined,
      require: (_model: string, key: { entity_id: number }) => site(key),
      inGame: () => [],
      subscribe: (listener: (changes: unknown[]) => void) => {
        listeners.push(listener);
        return () => {};
      },
    };
    const scene = new Scene();
    const manager = new MapSiteManager(
      scene,
      new PerspectiveCamera(),
      projection as never,
      store as never,
      plates as never,
      noGates() as never,
      noGates() as never,
    );
    await vi.waitFor(() => expect(standingBeasts(scene)).toEqual(deepBeastsOf("mine", "altar", "foundation")));
    expect(load).toHaveBeenCalledWith(FRONTIER_BEASTS[beastModel(DEEP_BEASTS.altar)].path);
    expect(load).not.toHaveBeenCalledWith(FRONTIER_BEASTS[beastModel(DEEP_BEASTS.core)].path);
    const basilisk = standingBeast(scene, beastModel(DEEP_BEASTS.altar))!;
    expect(basilisk.position.x).toBeCloseTo(getWorldPositionForHex({ col: altar, row: 0 }).x);
    expect(basilisk.scale.x).toBeCloseTo(
      riggedBeastRenderScale(beastModel(DEEP_BEASTS.altar), DEEP_BEASTS.altar.scale),
    );
    expect(models.map(({ name }) => name)).toEqual(["Essence core"]);
    const altarPlate = plates.setLabel.mock.calls.findLast(([plate]) => plate.entityId === altar)![0];
    expect(altarPlate.position.y).toBeCloseTo(
      riggedBeastHeight(beastModel(DEEP_BEASTS.altar), DEEP_BEASTS.altar.scale) + PLATE_CLEARANCE,
    );
    const published = publish.mock.lastCall![0];
    expect(published.drawnSites).toMatchObject({ "deep:altar": 1, "deep:core": 1 });
    expect(published.siteHexes).toMatchObject({ "deep:altar": { col: altar, row: 0, entity: altar } });
    beastTroops.set(altar, 0n);
    for (const listener of listeners)
      listener([{ model: "Guard", key: "altar", current: { structure_id: BigInt(altar) } }]);
    expect(standingBeasts(scene)).toEqual(deepBeastsOf("mine", "foundation"));
    await vi.waitFor(() => expect(models.map(({ name }) => name).toSorted()).toEqual(["Bane altar", "Essence core"]));
    manager.destroy();
  });

  it("waits for the clock before adding the Deep's models, then keeps the drawn sites during sync", async () => {
    const { manager, scene } = guardedSites(undefined);
    expect(models).toEqual([]);
    expect(standingBeasts(scene)).toEqual([]);
    headAt(100);
    await vi.waitFor(() => expect(standingBeasts(scene)).toEqual(deepBeastsOf("mine", "altar", "foundation", "core")));
    clock.tick = undefined;
    useChainTimeStore.setState({ nowMs: 0 });
    expect(standingBeasts(scene)).toEqual(deepBeastsOf("mine", "altar", "foundation", "core"));
    manager.destroy();
  });

  it("counts a guarded Deep site as drawn only once its beast stands on it", async () => {
    const { manager, scene } = guardedSites(undefined);
    const altarBeast = FRONTIER_BEASTS[beastModel(DEEP_BEASTS.altar)].path;
    const drawModel = siteOrBeastModelOfHeight(2);
    load.mockImplementation((path: string) => (path === altarBeast ? new Promise(() => {}) : drawModel(path)));
    headAt(100);
    await vi.waitFor(() => expect(standingBeasts(scene)).toEqual(deepBeastsOf("mine", "foundation", "core")));
    expect(publish.mock.lastCall![0].drawnSites).toEqual(
      Object.fromEntries(deepSites.map(({ key }) => [`deep:${key}`, key === "altar" ? 0 : 1])),
    );
    manager.destroy();
  });

  it("stands a beast beaten yesterday back on its site when the day turns, with no site fact arriving", async () => {
    const altar = 10 + deepSites.findIndex(({ key }) => key === "altar");
    const { manager, scene } = guardedSites(100, ["altar"]);
    await vi.waitFor(() => expect(standingBeasts(scene)).toEqual(deepBeastsOf("mine", "foundation", "core")));
    beastTroops.set(altar, 5_000n);
    headAt(clock.day + 100);
    await vi.waitFor(() => expect(standingBeasts(scene)).toEqual(deepBeastsOf("mine", "altar", "foundation", "core")));
    manager.destroy();
    clock.tick = 0;
  });

  it("draws each Aspect's gate on its tile as a portal wearing its Aspect's crest, named from the catalog, the viewer's own gate in their colour", () => {
    mode.id = "frontier";
    clock.tick = 0;
    viewer.address = 0x111n;
    const projection = { getTiles: () => [], subscribeTiles: () => () => {} };
    const plates = { setLabel: vi.fn(), retainOnly: vi.fn(), dispose: vi.fn(), setHover: vi.fn(), clearHover: vi.fn() };
    const gates = noGates();
    const store = {
      testDeepSites: true,
      absenceKnown: () => ({ known: true }),
      get: (model: string, key: { home?: bigint }) =>
        model === "DeepDay"
          ? gateDay
          : model === "DeepRules"
            ? geometry
            : model === "SliceRules"
              ? { day_unit_seconds: clock.day, tick_config: { armies_tick_in_seconds: 60n } }
              : model === "SettlementRules"
                ? { spacing: 1024 }
                : model === "GameRegistry"
                  ? {
                      start_main_at: 10n,
                      scheduled_end_at: BigInt(clock.day * 5),
                      end_at: BigInt(clock.day * 5),
                      seed: 1n,
                    }
                  : model === "HomeAspect" && key.home === 9n
                    ? { aspect: 2 }
                    : undefined,
      require: (model: string) =>
        model === "SettlementRules" ? { spacing: 1024 } : model === "DeepRules" ? geometry : undefined,
      inGame: () => [],
      structuresOwnedBy: (_game: number, owner: bigint) => (owner === 0x111n ? [{ entity_id: 9n }] : []),
      subscribe: () => () => {},
    };
    const manager = new MapSiteManager(
      new Scene(),
      new PerspectiveCamera(),
      projection as never,
      store as never,
      plates as never,
      gates as never,
      noGates() as never,
    );
    const drawn = gates.setLabel.mock.calls.map(([{ entityId, plate }]) => [
      entityId,
      plate.name,
      plate.icon,
      plate.crest,
      plate.relation,
    ]);
    expect(drawn).toEqual(aspects.map(({ id, name }) => [id, name, "portal", id, id === 2 ? "own" : "neutral"]));
    const [north] = deepGateTiles(geometry, gateDay, 1024);
    manager.hover({ col: north!.col, row: north!.row });
    expect(gates.setHover).toHaveBeenLastCalledWith(north!.aspect);
    manager.hover({ col: 0, row: 0 });
    expect(gates.clearHover).toHaveBeenCalled();
    manager.destroy();
  });

  it("tells on each Deep site the hexes from the viewer's own Aspect gate, and none to a watcher or a viewer with no realm", () => {
    mode.id = "frontier";
    clock.tick = 0;
    viewer.address = 0x111n;
    const tiles = [
      [526, 3575],
      [527, 3575],
      [526, 3578],
      [530, 3575],
    ].map(([col, row], index) => ({
      hexCoords: { col: col!, row: row!, alt: false },
      occupierType: TileOccupier.DeepSite,
      occupierId: 10 + index,
    }));
    const projection = { getTiles: () => tiles, subscribeTiles: () => () => {} };
    const plates = { setLabel: vi.fn(), retainOnly: vi.fn(), dispose: vi.fn(), setHover: vi.fn(), clearHover: vi.fn() };
    const homes = new Map([
      [0x111n, { realm: 9n, aspect: 2 }],
      [0x333n, { realm: 29n, aspect: 3 }],
    ]);
    const store = {
      testDeepSites: true,
      absenceKnown: () => ({ known: true }),
      get: (model: string, key: { home?: bigint }) =>
        model === "DeepDay"
          ? gateDay
          : model === "SliceRules"
            ? { day_unit_seconds: clock.day, tick_config: { armies_tick_in_seconds: 60n } }
            : model === "HomeAspect"
              ? [...homes.values()].find(({ realm }) => realm === key.home)
              : undefined,
      require: (model: string) =>
        model === "SettlementRules" ? { spacing: 1024 } : model === "DeepRules" ? geometry : undefined,
      inGame: () => [],
      structuresOwnedBy: (_game: number, owner: bigint) => {
        const home = homes.get(owner);
        return home ? [{ entity_id: home.realm }] : [];
      },
      subscribe: () => () => {},
    };
    const manager = new MapSiteManager(
      new Scene(),
      new PerspectiveCamera(),
      projection as never,
      store as never,
      plates as never,
      noGates() as never,
      noGates() as never,
    );
    const distances = () =>
      tiles.map(
        ({ occupierId }) =>
          plates.setLabel.mock.calls.findLast(([{ entityId }]) => entityId === occupierId)![0].plate.distance,
      );
    expect(distances()).toEqual([0, 1, 3, 4]);
    viewer.address = 0x333n;
    manager.resetLayer();
    expect(distances()).toEqual([18, 18, 15, 18]);
    viewer.address = 0x999n;
    manager.resetLayer();
    expect(distances()).toEqual([undefined, undefined, undefined, undefined]);
    viewer.address = 0x111n;
    overrideSpectateIntent(true);
    try {
      manager.resetLayer();
      expect(distances()).toEqual([undefined, undefined, undefined, undefined]);
    } finally {
      overrideSpectateIntent(false);
    }
    manager.destroy();
  });

  it("colours and labels each claimed Deep site by its owner's side, its garrison in slot order or undefended once drained, its beast while unclaimed, and re-places guard standards as garrisons drain", async () => {
    mode.id = "frontier";
    models.length = 0;
    load.mockReset();
    load.mockImplementation(siteOrBeastModelOfHeight(1.4));
    beastTroops.clear();
    clock.tick = 100;
    const context = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: "" };
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
    vi.spyOn(ImageLoader.prototype, "loadAsync").mockResolvedValue({ width: 256, height: 256 } as HTMLImageElement);
    const heldSpy = vi.spyOn(DeepLandmarkModel.prototype, "setHolderColorAt");
    const gameId = configManager.getActiveGameId();
    const [firstOrder, secondOrder] = ordersOfAspect(2);
    const [rivalOrder] = ordersOfAspect(3);
    const ringKinds = Array.from({ length: 13 }, (_, index) => deepSites[index % deepSites.length]!);
    const tiles = ringKinds.map((_, index) => tile(10 + index, TileOccupier.DeepSite));
    const altarSite = 10 + ringKinds.findIndex(({ key }) => key === "altar");
    beastTroops.set(altarSite, 5_000n * RESOURCE_PRECISION_BIGINT);
    const projection = { getTiles: () => tiles, subscribeTiles: () => () => {} };
    const plates = { setLabel: vi.fn(), retainOnly: vi.fn(), dispose: vi.fn(), setHover: vi.fn(), clearHover: vi.fn() };
    const rows: Record<string, Record<string, unknown>[]> = {
      SliceRules: [
        {
          game_id: gameId,
          day_unit_seconds: clock.day,
          tick_config: { armies_tick_in_seconds: 60n },
          capacity_config: { troop_capacity: 10 },
        },
      ],
      SettlementRules: [{ game_id: gameId, spacing: 1024 }],
      GameRegistry: [
        {
          game_id: gameId,
          start_main_at: 0n,
          scheduled_end_at: BigInt(clock.day * 5),
          end_at: BigInt(clock.day * 5),
          seed: 1n,
        },
      ],
      DeepRules: [
        {
          game_id: gameId,
          ...geometry,
          loss_per_tick: 500n * RESOURCE_PRECISION_BIGINT,
          beasts: deepSites.map((_, index) => ({ count: 5_000n * RESOURCE_PRECISION_BIGINT, bow: index % 2 === 1 })),
          building_pay: { center: 2, ring: 1 },
        },
      ],
      DeepDay: [{ game_id: gameId, day: 0n, ...gateDay }],
      RaceRules: [{ game_id: gameId }],
      BaneRules: [{ game_id: gameId }],
      DeepSite: ringKinds.map((kind, index) => ({
        game_id: gameId,
        entity_id: BigInt(10 + index),
        kind: kind.id,
        ring: 0,
        day: 0n,
        aspect: [2, 3, 2][index] ?? 0,
      })),
      Guard: [
        ...ringKinds.map((_, index) => ({
          game_id: gameId,
          structure_id: BigInt(10 + index),
          slot: 0,
          troops:
            10 + index === altarSite
              ? { category: "Archer", count: 5_000n * RESOURCE_PRECISION_BIGINT }
              : { count: [1_000n * RESOURCE_PRECISION_BIGINT, 500n * RESOURCE_PRECISION_BIGINT][index] ?? 0n },
        })),
        { game_id: gameId, structure_id: 10n, slot: 1, troops: { count: 500n * RESOURCE_PRECISION_BIGINT } },
      ],
      TileOccupancy: ringKinds.map((_, index) => ({
        game_id: gameId,
        entity_id: BigInt(10 + index),
        col: 10 + index,
        row: 0,
        alt: false,
      })),
      DeepTick: [{ game_id: gameId, paid_tick: 1n }],
      GarrisonSlot: [
        { game_id: gameId, structure_id: 10n, slot: 0, home: 9n },
        { game_id: gameId, structure_id: 10n, slot: 1, home: 19n },
        { game_id: gameId, structure_id: 11n, slot: 0, home: 29n },
      ],
      HomeAspect: [
        { game_id: gameId, home: 9n, aspect: 2 },
        { game_id: gameId, home: 19n, aspect: 2 },
        { game_id: gameId, home: 29n, aspect: 3 },
      ],
      Structure: [
        { game_id: gameId, entity_id: 9n, owner: 0x111n, metadata: { order: firstOrder!.orderId } },
        { game_id: gameId, entity_id: 19n, owner: 0x222n, metadata: { order: secondOrder!.orderId } },
        { game_id: gameId, entity_id: 29n, owner: 0x333n, metadata: { order: rivalOrder!.orderId } },
        { game_id: gameId, entity_id: 10n, owner: 0x222n, metadata: { order: 0 } },
        { game_id: gameId, entity_id: 11n, owner: 0x333n, metadata: { order: 0 } },
        { game_id: gameId, entity_id: 12n, owner: 0x111n, metadata: { order: 0 } },
      ],
    };
    const matchKey = (row: Record<string, unknown>, key: Record<string, unknown>) =>
      Object.entries(key).every(([field, value]) => String(row[field]) === String(value));
    const get = (model: string, key: Record<string, unknown>) => rows[model]?.find((row) => matchKey(row, key));
    const store = {
      get,
      require: (model: string, key: Record<string, unknown>) => {
        const row = get(model, key);
        if (!row) throw new Error(`missing ${model}`);
        return row;
      },
      requireOrAbsent: (model: string, key: Record<string, unknown>) => ({ known: get(model, key) ?? null }),
      absenceKnown: () => ({ known: true }),
      entityOccupancy: (game_id: number, entity_id: bigint) => get("TileOccupancy", { game_id, entity_id }),
      inGame: (model: string) => rows[model] ?? [],
      structuresOwnedBy: (_gameId: number, owner: bigint) =>
        (rows.Structure ?? []).filter((row) => row.owner === owner),
      subscribe: () => () => {},
    };
    const scene = new Scene();
    const manager = new MapSiteManager(
      scene,
      new PerspectiveCamera(),
      projection as never,
      store as never,
      plates as never,
      noGates() as never,
      noGates() as never,
    );
    await vi.waitFor(() => {
      expect(heldSpy).toHaveBeenCalledWith(0, SIDE_HEX.ally);
      expect(heldSpy).toHaveBeenCalledWith(0, SIDE_HEX.enemy);
      expect(heldSpy).toHaveBeenCalledWith(0, SIDE_HEX.own);
    });
    const plateOf = (entityId: number) =>
      plates.setLabel.mock.calls.findLast(([plate]) => plate.entityId === entityId)![0].plate;
    const claimed = (entityId: number) => {
      const plate = plateOf(entityId);
      return [plate.relation, plate.named, plate.owner, plate.name, plate.crest, plate.guards];
    };
    const knights = (count: number) => ({ type: "knight", tier: null, count });
    expect(claimed(10)).toEqual([
      "ally",
      true,
      words.ownerAndAspect(getPlayerDisplayName(0x222n), aspectName(2)),
      ringKinds[0]!.name,
      2,
      [knights(1_000), knights(500)],
    ]);
    expect(claimed(11)).toEqual([
      "enemy",
      true,
      words.ownerAndAspect(getPlayerDisplayName(0x333n), aspectName(3)),
      ringKinds[1]!.name,
      3,
      [knights(500)],
    ]);
    expect(claimed(12)).toEqual([
      "own",
      true,
      words.ownerAndAspect(getPlayerDisplayName(0x111n), aspectName(2)),
      ringKinds[2]!.name,
      2,
      [],
    ]);
    const altar = plateOf(altarSite);
    const basilisk = beastModel(DEEP_BEASTS.altar);
    expect([altar.relation, altar.named, altar.beast, altar.place, altar.icon, altar.reward, altar.guards]).toEqual([
      "neutral",
      false,
      undefined,
      ringKinds.find(({ key }) => key === "altar")!.name,
      beastMeaning(basilisk),
      words.deep.altarPlate,
      [{ type: "archer", tier: null, count: 5_000, beast: basilisk }],
    ]);
    expect(
      deepSitePlatePay(store as never, gameId, { kind: nativeRuleConstants.DEEP_FOUNDATION, buildingPay: 3 }),
    ).toBe(words.deep.foundationPlate(3));
    rows.BaneRules = [];
    rows.RaceRules = [];
    expect(
      deepSitePlatePay(store as never, gameId, { kind: nativeRuleConstants.DEEP_FOUNDATION, buildingPay: 3 }),
    ).toBeUndefined();
    const noRulesManager = new MapSiteManager(
      new Scene(),
      new PerspectiveCamera(),
      projection as never,
      store as never,
      plates as never,
      noGates() as never,
      noGates() as never,
    );
    expect(plateOf(altarSite).reward).toBeUndefined();
    noRulesManager.destroy();
    rows.BaneRules = [{ game_id: gameId }];
    rows.RaceRules = [{ game_id: gameId }];
    heldSpy.mockClear();
    const watchedGame = { chainId: "WATCH_TEST", gameId, name: "WATCH_TEST" };
    setActiveGame(watchedGame);
    overrideSpectateIntent(true);
    setOpenGameSeats(watchedGame, [0x333n, 0x222n]);
    try {
      expect(heldSpy).toHaveBeenCalledWith(0, SEAT_COLOURS[0]);
      expect(heldSpy).toHaveBeenCalledWith(0, SEAT_COLOURS[1]);
      expect([plateOf(11).relation, plateOf(11).watched?.colour]).toEqual(["neutral", SEAT_COLOURS[0]]);
      expect([plateOf(altarSite).relation, plateOf(altarSite).watched?.colour]).toEqual([
        "neutral",
        seatSide(null).colour,
      ]);
    } finally {
      setOpenGameSeats(watchedGame, []);
      overrideSpectateIntent(false);
    }
    const signum = scene.getObjectByName(ORDER_STANDARD_NAME)!;
    const emblem = signum.getObjectByName("Order signum emblem") as InstancedMesh;
    const cell = emblem.geometry.getAttribute("signumOrderCell");
    expect(emblem.count).toBe(3);
    const atlasCell = (orderId: number) => orders.findIndex((order) => order.orderId === orderId);
    expect([cell.getX(0), cell.getX(1), cell.getX(2)]).toEqual([
      atlasCell(secondOrder!.orderId),
      atlasCell(firstOrder!.orderId),
      atlasCell(rivalOrder!.orderId),
    ]);

    heldSpy.mockClear();
    headAt(120);
    expect(heldSpy).toHaveBeenCalledWith(0, SIDE_HEX.ally);
    expect(heldSpy).toHaveBeenCalledWith(0, SIDE_HEX.enemy);
    expect(emblem.count).toBe(1);
    expect(cell.getX(0)).toBe(atlasCell(firstOrder!.orderId));

    heldSpy.mockClear();
    headAt(180);
    expect(heldSpy).toHaveBeenCalledWith(0, SIDE_HEX.ally);
    expect(heldSpy).toHaveBeenCalledWith(0, SIDE_HEX.enemy);
    expect([plateOf(10).guards, plateOf(11).guards]).toEqual([[], []]);
    expect(emblem.count).toBe(0);

    manager.destroy();
    clock.tick = 0;
  });

  it("throws loudly on missing Deep config and waits quietly while Deep sync is incomplete", () => {
    mode.id = "frontier";
    clock.tick = 100;
    const gameId = configManager.getActiveGameId();
    const projection = { getTiles: () => [], subscribeTiles: () => () => {} };
    const plates = { setLabel: vi.fn(), retainOnly: vi.fn(), dispose: vi.fn(), setHover: vi.fn(), clearHover: vi.fn() };
    const missingRulesStore = {
      absenceKnown: () => ({ known: true }),
      get: () => undefined,
      require: () => {
        throw new Error("unexpected");
      },
      inGame: (model: string) =>
        model === "DeepSite" ? [{ game_id: gameId, entity_id: 10n, kind: 0, ring: 0, day: 0n }] : [],
      subscribe: () => () => {},
    };
    expect(
      () =>
        new MapSiteManager(
          new Scene(),
          new PerspectiveCamera(),
          projection as never,
          missingRulesStore as never,
          plates as never,
          noGates() as never,
          noGates() as never,
        ),
    ).toThrow("Deep sites are missing their preset rules");

    const missingCalendarStore = {
      absenceKnown: () => ({ known: true }),
      get: (model: string) => (model === "DeepRules" ? { game_id: gameId, ...geometry } : undefined),
      require: (model: string) => (model === "SettlementRules" ? { spacing: 1024 } : undefined),
      inGame: () => [],
      structuresOwnedBy: () => [],
      subscribe: () => () => {},
    };
    expect(
      () =>
        new MapSiteManager(
          new Scene(),
          new PerspectiveCamera(),
          projection as never,
          missingCalendarStore as never,
          plates as never,
          noGates() as never,
          noGates() as never,
        ),
    ).toThrow("Deep sites require expedition rules");

    const incompleteSyncStore = {
      absenceKnown: () => ({ unknown: "INCOMPLETE_SNAPSHOT" }),
      get: (model: string) =>
        model === "DeepRules"
          ? { game_id: gameId, ...geometry }
          : model === "SliceRules"
            ? { game_id: gameId, day_unit_seconds: clock.day, tick_config: { armies_tick_in_seconds: 60n } }
            : model === "SettlementRules"
              ? { game_id: gameId, spacing: 1024 }
              : model === "GameRegistry"
                ? {
                    game_id: gameId,
                    start_main_at: 0n,
                    scheduled_end_at: BigInt(clock.day * 5),
                    end_at: BigInt(clock.day * 5),
                    seed: 1n,
                  }
                : undefined,
      require: (model: string) => (model === "SettlementRules" ? { spacing: 1024 } : undefined),
      inGame: (model: string) =>
        model === "DeepSite" ? [{ game_id: gameId, entity_id: 10n, kind: 0, ring: 0, day: 0n }] : [],
      structuresOwnedBy: () => [],
      subscribe: () => () => {},
    };
    const manager = new MapSiteManager(
      new Scene(),
      new PerspectiveCamera(),
      projection as never,
      incompleteSyncStore as never,
      plates as never,
      noGates() as never,
      noGates() as never,
    );
    manager.destroy();
    clock.tick = 0;
  });

  it("compiles a site model through compilePipelines before attaching it to the scene", async () => {
    mode.id = "frontier";
    clock.tick = 0;
    load.mockReset();
    load.mockResolvedValue({ scene: new Mesh(new BoxGeometry(1, 2, 1), new MeshBasicMaterial()) });
    const scene = new Scene();
    const tiles = [tile(4, TileOccupier.Well)];
    const projection = { getTiles: () => tiles, subscribeTiles: () => () => {} };
    const plates = { setLabel: vi.fn(), retainOnly: vi.fn(), dispose: vi.fn(), setHover: vi.fn(), clearHover: vi.fn() };
    const store = {
      absenceKnown: () => ({ known: true }),
      get: () => undefined,
      inGame: () => [],
      subscribe: () => () => {},
    };
    let finishCompile!: () => void;
    const compilePipelines = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishCompile = resolve;
        }),
    );

    const manager = new MapSiteManager(
      scene,
      new PerspectiveCamera(),
      projection as never,
      store as never,
      plates as never,
      noGates() as never,
      noGates() as never,
      undefined,
      compilePipelines,
    );

    await vi.waitFor(() => expect(compilePipelines).toHaveBeenCalledOnce());
    const well = models.at(-1)!;
    expect(well.group.parent).toBeNull();

    finishCompile();
    await vi.waitFor(() => expect(well.group.parent).toBe(scene));
    manager.destroy();
  });
});

function guardedSites(tick: number | undefined, beaten: string[] = []) {
  mode.id = "frontier";
  models.length = 0;
  load.mockReset();
  load.mockImplementation(siteOrBeastModelOfHeight(2));
  clock.tick = tick;
  beastTroops.clear();
  deepSites.forEach(({ key }, index) => {
    beastTroops.set(10 + index, beaten.includes(key) ? 0n : 5_000n);
  });
  const tiles = deepSites.map((_, index) => tile(10 + index, TileOccupier.DeepSite));
  const projection = { getTiles: () => tiles, subscribeTiles: () => () => {} };
  const plates = { setLabel: vi.fn(), retainOnly: vi.fn(), dispose: vi.fn(), setHover: vi.fn(), clearHover: vi.fn() };
  const site = (key: { entity_id: number }) => ({ kind: deepSites[Number(key.entity_id) - 10]!.id });
  const store = {
    testDeepSites: true,
    absenceKnown: () => ({ unknown: "INCOMPLETE_SNAPSHOT" }),
    get: (model: string, key: { entity_id: number }) => (model === "DeepSite" ? site(key) : undefined),
    require: (_model: string, key: { entity_id: number }) => site(key),
    inGame: () => [],
    subscribe: () => () => {},
  };
  const scene = new Scene();
  return {
    manager: new MapSiteManager(
      scene,
      new PerspectiveCamera(),
      projection as never,
      store as never,
      plates as never,
      noGates() as never,
      noGates() as never,
    ),
    plates,
    scene,
  };
}

function headAt(tick: number) {
  clock.tick = tick;
  useChainTimeStore.setState({ nowMs: tick * 1000 });
}

const ALL_KIND_NAMES = deepSites.map(({ name }) => name).toSorted();

const BEAST_BONES = ["mixamorigRightHandMiddle1", "mixamorigRightHandIndex1", "mixamorigSpine2"];

function siteOrBeastModelOfHeight(height: number) {
  return async (path: string) => {
    const scene = new Mesh(new BoxGeometry(1, height, 1), new MeshStandardMaterial());
    scene.name = path;
    for (const name of BEAST_BONES) scene.add(Object.assign(new Object3D(), { name }));
    return { path, scene, animations: [] };
  };
}

const speciesOfPath = (path: string) =>
  (Object.keys(FRONTIER_BEASTS) as FrontierSpecies[]).find((species) => FRONTIER_BEASTS[species].path === path);

const beastsOn = (scene: Scene) => scene.getObjectByName("rigged-frontier-beasts")?.children ?? [];

const deepBeastsOf = (...keys: (typeof deepSites)[number]["key"][]) =>
  keys.map((key) => beastModel(DEEP_BEASTS[key])).toSorted();

const standingBeasts = (scene: Scene) =>
  beastsOn(scene)
    .map(({ name }) => speciesOfPath(name))
    .toSorted();

const standingBeast = (scene: Scene, species: FrontierSpecies) =>
  beastsOn(scene).find(({ name }) => speciesOfPath(name) === species);
