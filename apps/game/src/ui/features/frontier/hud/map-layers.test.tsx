import { iconUrl } from "@/ui/design-system/icon-meaning";
import { TroopType } from "@bibliothecadao/types";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useUIStore } from "@/hooks/store/use-ui-store";
import { InGame } from "@/testing/in-game";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { requestLayerView } from "@/three/scenes/worldmap-layer-request";
import {
  type ExpeditionRules,
  expeditionDayEndsAt,
  readExpeditionRules,
  realmPlaceInLayer,
  setBlockTimestampSource,
  structureMapPosition,
} from "@bibliothecadao/eternum";
import {
  deepCenter,
  nativeResearchConstants as research,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import { WorldSpatialProjection } from "@bibliothecadao/eternum/game-sync";

import { researchedFact, spireLoreFact } from "@/ui/features/frontier/research/research-fixture";
import { frontierDay } from "../deploy/deploy-fixture";
import { campBeside } from "../sites/site-fixture";

import { selectLayer, type MapLayers, useMapLayers } from "./map-layers";
import { PlaceSwitch } from "./surface-deep-switch";

const context = {
  store: null as NativeFactStore | null,
  mapView: true,
};
const showMap = (shown: boolean) => {
  context.mapView = shown;
  window.history.replaceState({}, "", shown ? "/g/0xa1/1/map" : "/g/0xa1/1/hex");
};
const inGame = (ui: ReactNode) => <InGame store={context.store!}>{ui}</InGame>;
vi.mock("@/three/scenes/worldmap-layer-request", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/three/scenes/worldmap-layer-request")>()),
  requestLayerView: vi.fn(),
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  showMap(true);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  setBlockTimestampSource(null);
  vi.clearAllMocks();
});

const placeRows = () => {
  if (!document.querySelector("[data-surface-deep-switch]"))
    act(() => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());
  return [...document.querySelectorAll<HTMLButtonElement>('[data-surface-deep-switch] [role="tab"]')];
};

const tabNamed = (word: string) => placeRows().find((tab) => tab.getAttribute("aria-label") === word)!;

const pressTab = (word: string) => {
  const tab = tabNamed(word);
  act(() => tab.click());
};

const layersShowingII = (go: MapLayers["go"]): MapLayers => ({ layers: [0, 1, 2], shown: 2, go });

describe("the map's layers", () => {
  it("lists the four layers with locked Deep disabled and switches directly between unlocked layers", () => {
    const go = vi.fn();
    const layers = layersShowingII(go);
    act(() =>
      root.render(
        <PlaceSwitch isMapView layers={layers} onGoRealm={() => {}} onGoSurface={() => selectLayer(layers, 0)} />,
      ),
    );
    expect(
      placeRows().map((row) => [row.getAttribute("aria-label"), row.getAttribute("aria-selected"), row.disabled]),
    ).toEqual([
      ["Surface", "false", false],
      ["Veil", "false", false],
      ["Hollow", "true", false],
      ["Deep", "false", true],
    ]);
    expect(tabNamed("Hollow").querySelector("img")?.getAttribute("src")).toBe(iconUrl("depth-2"));

    pressTab("Veil");
    expect(go).toHaveBeenCalledWith(1);

    pressTab("Hollow");
    expect(go).toHaveBeenCalledTimes(1);

    pressTab("Surface");
    expect(go).toHaveBeenLastCalledWith(0);
  });
});

const researchedDay = (lore: number = research.LORE_SPIRES) => {
  const { store } = campBeside();
  store.applyFacts([researchedFact(research.LORE_RESEARCH, lore)] as never);
  context.store = store;
  const rules = readExpeditionRules(store, 1)!;
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const now = expeditionDayEndsAt(rules, rules.startMainAt) + 10;
  clockAt(store, now);
  return { store, realm, rules };
};

const clockAt = (store: NativeFactStore, seconds: number) =>
  act(() => {
    useChainTimeStore.getState().anchor({ timestamp: seconds * 1_000 });
    setBlockTimestampSource(() => seconds);
    store.setSnapshot({ gameId: 1, complete: true, actor: "0x111", timestamp: seconds });
  });

const LayerSwitch = ({ rules, realm }: { rules: ExpeditionRules; realm: NativeRows["Structure"] }) => {
  const layers = useMapLayers(rules, realm, realm);
  return (
    <PlaceSwitch
      isMapView={context.mapView}
      layers={layers}
      onGoRealm={() => {}}
      onGoSurface={() => layers && selectLayer(layers, 0)}
    />
  );
};

describe("the layer switch over the real layers", () => {
  it("keeps Surface selected when the camera points below row zero", () => {
    const { rules, realm } = researchedDay();
    showMap(true);
    useUIStore.setState({ cameraTargetHex: { col: 5, row: -1 } });
    act(() => root.render(inGame(<LayerSwitch rules={rules} realm={realm} />)));
    expect(tabNamed("Surface").getAttribute("aria-selected")).toBe("true");
    pressTab("Surface");
    expect(requestLayerView).not.toHaveBeenCalled();
  });

  it("locks all depths before Veil and selects Realm on the realm board", () => {
    const { rules, realm } = researchedDay(0);
    showMap(true);
    act(() => root.render(inGame(<LayerSwitch rules={rules} realm={realm} />)));
    expect(
      placeRows()
        .filter((row) => row.dataset.depth !== undefined)
        .every((row) => row.disabled),
    ).toBe(true);
    act(() => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());

    const unlocked = researchedDay(3);
    showMap(false);
    act(() => root.render(inGame(<LayerSwitch rules={unlocked.rules} realm={unlocked.realm} />)));
    expect(host.querySelector('[data-place-switch] button[aria-label="Realm"]')!.getAttribute("aria-pressed")).toBe(
      "true",
    );
  });
});

const DEEP_RULES = {
  game_id: 1,
  ring_spacing: 6,
  growth: [100, 200],
  edge_rings: 1,
  beasts: [
    { count: 1000n, bow: false },
    { count: 1000n, bow: true },
    { count: 1000n, bow: false },
    { count: 1000n, bow: true },
  ],
  loss_per_tick: 1n,
  core_per_tick: 1n,
  mine_per_tick: 1n,
  building_pay: { center: 2, ring: 1 },
  altar_threshold: 10,
};

describe("the shared Deep in the map layer menu", () => {
  it("shows Deep and visits its shared center", () => {
    const { store, realm } = researchedDay(3);
    store.applyFacts([
      {
        model: "SettlementRules",
        key: "0x2",
        value: { ...store.require("SettlementRules", { game_id: 1 }), spacing: 1024 },
      },
      { model: "DeepRules", key: "0xdeef", value: DEEP_RULES },
    ] as never);
    const rules = readExpeditionRules(store, 1)!;
    showMap(true);
    useUIStore.setState({ cameraTargetHex: { col: 512, row: 512 } });
    act(() => root.render(inGame(<LayerSwitch rules={rules} realm={realm} />)));
    expect(
      placeRows()
        .filter((row) => row.dataset.depth !== undefined)
        .map((row) => row.getAttribute("aria-label")),
    ).toEqual(["Veil", "Hollow", "Deep"]);
    pressTab("Deep");
    expect(requestLayerView).toHaveBeenCalledTimes(1);
    expect(requestLayerView).toHaveBeenCalledWith(deepCenter(rules.spacing));
    act(() => useUIStore.setState({ cameraTargetHex: deepCenter(rules.spacing) }));
    expect(tabNamed("Deep").getAttribute("aria-selected")).toBe("true");
  });

  it("opens the Deep at the gate of the player's own Aspect", () => {
    const { store, realm } = researchedDay(3);
    store.applyFacts([
      {
        model: "SettlementRules",
        key: "0x2",
        value: { ...store.require("SettlementRules", { game_id: 1 }), spacing: 1024 },
      },
      { model: "DeepRules", key: "0xdeef", value: DEEP_RULES },
      { model: "DeepDay", key: "0xdee1", value: { game_id: 1, day: "1", size: 1, points: [2, 0, 3, 1] } },
      { model: "HomeAspect", key: "0xa59", value: { game_id: 1, home: realm.entity_id, aspect: 2 } },
    ] as never);
    const rules = readExpeditionRules(store, 1)!;
    showMap(true);
    useUIStore.setState({ cameraTargetHex: { col: 512, row: 512 } });
    act(() => root.render(inGame(<LayerSwitch rules={rules} realm={realm} />)));
    pressTab("Deep");
    expect(requestLayerView).toHaveBeenLastCalledWith({ col: 499, row: 3575 });
  });

  it("recognizes a Deep camera tile even when the watched realm has not reached depth 3 and returns to the realm site on Surface", () => {
    const { store, realm } = researchedDay(1);
    store.applyFacts([
      {
        model: "SettlementRules",
        key: "0x2",
        value: { ...store.require("SettlementRules", { game_id: 1 }), spacing: 1024 },
      },
      { model: "DeepRules", key: "0xdeef", value: DEEP_RULES },
    ] as never);
    const rules = readExpeditionRules(store, 1)!;
    const site = structureMapPosition(store, realm)!;
    expect(site.x).not.toBe(deepCenter(rules.spacing).col);
    showMap(true);
    useUIStore.setState({ cameraTargetHex: deepCenter(rules.spacing) });
    const seen: { current: MapLayers | null } = { current: null };
    const Probe = () => {
      seen.current = useMapLayers(rules, realm, realm);
      return null;
    };
    act(() => root.render(inGame(<Probe />)));
    expect(seen.current?.shown).toBe("deep");
    expect(seen.current?.layers).toEqual([0]);
    act(() => seen.current!.go(0));
    expect(requestLayerView).toHaveBeenCalledTimes(1);
    expect(requestLayerView).toHaveBeenCalledWith({ col: site.x, row: site.y });
  });

  it("finds the army before the last view and otherwise returns to that view", () => {
    const { store, row: realm } = frontierDay(undefined, [TroopType.Knight]);
    context.store = store;
    store.applyFacts([spireLoreFact()] as never);
    const rules = readExpeditionRules(store, 1)!;
    const now = rules.startMainAt + 1;
    clockAt(store, now);
    const home = realmPlaceInLayer(store, realm, 0, now)!;
    const veil = realmPlaceInLayer(store, realm, 1, now)!;
    const remembered = { ...veil, col: veil.col + 2 };
    const army = { ...veil, col: veil.col - 1 };
    const move = (at: { col: number; row: number }) => {
      const current = store.entityOccupancy(1, 80)!;
      store.applyFacts([
        { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", current)!, value: null },
        { model: "TileOccupancy", key: at === army ? "0x701" : "0x702", value: { ...current, ...at } },
      ] as never);
    };
    move(army);
    showMap(true);
    useUIStore.setState({ cameraTargetHex: remembered });
    act(() => root.render(inGame(<LayerSwitch rules={rules} realm={realm} />)));
    act(() => {
      useUIStore.setState({ cameraTargetHex: home });
    });
    pressTab("Veil");
    expect(requestLayerView).toHaveBeenLastCalledWith(army);
    act(() => {
      move(home);
    });
    pressTab("Veil");
    expect(requestLayerView).toHaveBeenLastCalledWith(remembered);
  });

  it("keeps explored Veil and Hollow tiles in scope and visible when switching layers with zero armies", () => {
    const { store, row: realm } = frontierDay();
    store.applyFacts([
      {
        model: "SettlementRules",
        key: "0x2",
        value: { ...store.require("SettlementRules", { game_id: 1 }), spacing: 100 },
      },
      spireLoreFact(),
      { model: "HomeAspect", key: "0xa59", value: { game_id: 1, home: realm.entity_id, aspect: 3 } },
    ] as never);
    context.store = store;
    const rules = readExpeditionRules(store, 1)!;
    const now = expeditionDayEndsAt(rules, rules.startMainAt) + 10;
    clockAt(store, now);
    const site = structureMapPosition(store, realm)!;
    const origin = { col: site.x, row: site.y };
    const siteBelow = realmPlaceInLayer(store, realm, 1, now)!;
    const veil = { ...siteBelow, col: siteBelow.col + 15 };
    const hollow = realmPlaceInLayer(store, realm, 2, now)!;
    expect([siteBelow.col, hollow.col]).toEqual([origin.col, 250]);

    store.applyFacts([
      {
        model: "TileOpt",
        key: "0x700",
        value: { game_id: 1, alt: false, col: veil.col + 5, row: veil.row, data: 4n << 41n },
      },
      {
        model: "TileOpt",
        key: "0x701",
        value: { game_id: 1, alt: false, col: veil.col, row: veil.row, data: 4n << 41n },
      },
      {
        model: "TileOpt",
        key: "0x702",
        value: { game_id: 1, alt: false, col: hollow.col, row: hollow.row, data: 4n << 41n },
      },
    ] as never);

    expect([...store.inGame("ExplorerTroops", 1)]).toEqual([]);
    expect(store.absenceKnown("TileOpt", { game_id: 1, alt: false, col: veil.col, row: veil.row })).toEqual({
      known: true,
    });
    expect(store.absenceKnown("TileOpt", { game_id: 1, alt: false, col: hollow.col, row: hollow.row })).toEqual({
      known: true,
    });

    const projection = new WorldSpatialProjection({ store, bucketSize: 4 });
    projection.start();
    try {
      showMap(true);
      useUIStore.setState({ cameraTargetHex: origin });
      act(() => root.render(inGame(<LayerSwitch rules={rules} realm={realm} />)));

      pressTab("Veil");
      expect(requestLayerView).toHaveBeenLastCalledWith(veil);
      expect(
        projection
          .getTilesInBounds({
            alt: false,
            minCol: veil.col - 1,
            maxCol: veil.col + 1,
            minRow: veil.row - 1,
            maxRow: veil.row + 1,
          })
          .map(({ hexCoords }) => hexCoords),
      ).toEqual([{ alt: false, ...veil }]);

      pressTab("Hollow");
      expect(requestLayerView).toHaveBeenLastCalledWith(hollow);
      expect(
        projection
          .getTilesInBounds({
            alt: false,
            minCol: hollow.col - 1,
            maxCol: hollow.col + 1,
            minRow: hollow.row - 1,
            maxRow: hollow.row + 1,
          })
          .map(({ hexCoords }) => hexCoords),
      ).toEqual([{ alt: false, ...hollow }]);
    } finally {
      projection.dispose();
    }
  });
});
