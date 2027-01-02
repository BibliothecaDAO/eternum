import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { languages, sharedWords, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { chooseLanguage } from "@/language";
import { nonEmpty } from "@/testing/non-empty";
import { setViewportWidth } from "@/shell/frame/test-viewport";
import { picturesInFramePlace } from "@/testing/game-interface";
import { BUILDING_IMAGES_PATH } from "@/ui/features/settlement/construction/building-thumbnail";
import { buttonSeen, DrawnSheet, seenText } from "@/testing/frontier/drawn-sheet";

vi.mock("@/audio/core/AudioManager", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/audio/core/AudioManager")>()),
  AudioManager: { getInstance: () => ({ isInitialized: () => false, play: () => Promise.resolve(null) }) },
}));

import { GameProvider } from "@/hooks/context/game-context";
import { inFlight } from "@/hooks/store/use-actions-in-flight";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { toast } from "@/ui/features/event-feed/notify";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import { costLine, PRICE_FACES, type Price } from "@/ui/design-system/kit/price-faces";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";
import { setBuildingCount, configManager, type GameClient, setBlockTimestampSource } from "@bibliothecadao/eternum";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import {
  buildingName,
  buildingOpensAtLevel,
  BuildingType,
  formatCharge,
  formatPercent,
  formatRate,
  FRONTIER_BUILDING_TYPES,
  rankName,
  RealmLevels,
  ResourcesIds,
} from "@bibliothecadao/types";
import release from "../../../../../../../contracts/l3/world-native/schema/release-definition.json";
import { FRONTIER_STORES, STORE_KINDS } from "../stores";
import { buildingCounts, realmBoard } from "./build-fixture";
import { readStanding } from "./plot-effect";
import { formatBps } from "./place-gain";
import { buildGroupOf } from "./build-options";
import { BuildingsInFlight, BuildSheet } from "./build-sheet";

beforeEach(() => setViewportWidth(1440));

const LIST_LOOK = hudLook("frontier", false);

const selectPlot = ({ col, row }: { col: number; row: number }) =>
  useUIStore.getState().setSelectedBuildingHex({ structureId: 7, innerCol: col, innerRow: row });

afterEach(() => {
  vi.unstubAllGlobals();
  useUIStore.getState().setSelectedBuildingHex(null);
  disposeGameSyncSession();
  setBlockTimestampSource(null);
  useUIStore.getState().setPreviewBuilding(null);
});

const atKingdom = (realm: ReturnType<typeof realmBoard>["realm"]) => ({
  ...realm,
  base: { ...realm.base, level: RealmLevels.Kingdom },
});

const buildButton = (host: HTMLElement) =>
  [...host.querySelectorAll("button")].find((button) => [words.build, words.building].includes(seenText(button)));

const showList = (host: HTMLElement) => act(() => buttonSeen(host, words.places.allBuildings)!.click());

const cardIn = (host: HTMLElement, name: string) =>
  host.querySelector<HTMLButtonElement>(`[data-build-card="${name}"]`)!;
const namesIn = (within: Element, only = "") =>
  [...within.querySelectorAll<HTMLElement>(`[data-build-card]${only}`)].map((card) => card.dataset.buildCard);
const tipOf = (card: Element) => card.querySelector('[role="tooltip"]')!.textContent;
const refusalIn = (host: HTMLElement) => host.querySelector('[data-build-chosen] [role="status"]')?.textContent;

const footPrice = (host: HTMLElement) =>
  [...host.querySelectorAll('[data-build-chosen] [role="img"]')].map((part) => part.getAttribute("aria-label"));

const pickedPrice = (host: HTMLElement) => {
  const price = host.querySelector('[data-build-card][aria-pressed="true"] [data-build-price]');
  const named = [...(price?.querySelectorAll('[role="img"]') ?? [])].map((part) => part.getAttribute("aria-label"));
  return named.length > 0 ? named.join(" · ") : price?.textContent;
};

describe("the build sheet", () => {
  it("moves the turned preview to a second free plot and builds only there", async () => {
    const { store, realm } = realmBoard();
    const plot = { col: 11, row: 10 };
    selectPlot(plot);
    const placeBuildings = vi.fn(() => Promise.resolve({ transaction_hash: "0x1" }));
    installActiveGameClient({
      connect() {},
      disconnect() {},
      dispose() {},
      actions: { placeBuildings },
      waitForAction: () => Promise.resolve({ hash: "0x1", block: 9, status: "SUCCEEDED" }),
    } as unknown as GameClient);
    const onClose = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const draw = (plot: { col: number; row: number }) =>
      act(() =>
        root.render(
          <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
            <DrawnSheet look={LIST_LOOK} />
            <BuildSheet realm={realm} plot={plot} onClose={onClose} />
          </GameProvider>,
        ),
      );
    draw(plot);
    const card = (name: string) => cardIn(host, name);
    const build = () => buildButton(host);
    expect(namesIn(host, '[aria-pressed="true"]')).toEqual([]);
    expect(useUIStore.getState().previewBuilding).toBeNull();
    expect(build()).toBeUndefined();

    act(() => card(buildingName(BuildingType.ResourceKnightT1, true)).click());
    expect(useUIStore.getState().previewBuilding).toMatchObject({
      type: BuildingType.ResourceKnightT1,
      plots: [plot],
      facing: 0,
    });
    showList(host);
    act(() => card("Farm").click());
    expect(build()).toBeDefined();

    act(() => buttonSeen(host, words.turn)!.click());
    const next = { col: 10, row: 11 };
    act(() => {
      for (const press of ["pointerdown", "pointerup"])
        document.body.dispatchEvent(new MouseEvent(press, { bubbles: true }));
    });
    expect(onClose).not.toHaveBeenCalled();
    act(() => selectPlot(next));
    draw(next);
    expect(host.querySelector("[data-build-placing]")).not.toBeNull();
    expect(useUIStore.getState().previewBuilding).toMatchObject({
      type: BuildingType.ResourceWheat,
      plots: [next],
      facing: 1,
    });
    expect(placeBuildings).not.toHaveBeenCalled();
    await act(async () => build()!.click());
    expect(placeBuildings).toHaveBeenCalledWith(
      expect.objectContaining({ structureId: 7, buildingType: BuildingType.ResourceWheat, hexes: [next], facing: 1 }),
    );
    expect(onClose).toHaveBeenCalledOnce();
    act(() => root.unmount());
    expect(useUIStore.getState().previewBuilding).toBeNull();
    host.remove();
  });

  /** A build sheet whose build is sent and whose outcome the test settles, beside the HUD's ghost of builds in flight. */
  const buildInFlight = () => {
    const { store, realm } = realmBoard();
    const plot = { col: 11, row: 10 };
    selectPlot(plot);
    let settle: (outcome: unknown) => void = () => {};
    const placeBuildings = vi.fn(() => Promise.resolve({ transaction_hash: "0x1" }));
    installActiveGameClient({
      connect() {},
      disconnect() {},
      dispose() {},
      actions: { placeBuildings },
      waitForAction: () => new Promise((resolve) => (settle = resolve)),
    } as unknown as GameClient);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const draw = (sheetOpen: boolean) =>
      act(() =>
        root.render(
          <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
            <DrawnSheet look={LIST_LOOK} />
            {sheetOpen && <BuildSheet realm={realm} plot={plot} onClose={() => draw(false)} />}
            <BuildingsInFlight />
          </GameProvider>,
        ),
      );
    const pick = (name: string) => act(() => cardIn(host, name).click());
    draw(true);
    pick("Farm");
    const build = () => buildButton(host);
    const unmount = () => {
      act(() => root.unmount());
      host.remove();
    };
    return {
      host,
      plot,
      placeBuildings,
      build,
      pick,
      draw,
      unmount,
      settle: (o: unknown) => act(async () => settle(o)),
    };
  };
  const ghost = () => useUIStore.getState().previewBuilding;

  it("places one building for two presses, closes as it leaves, and keeps its ghost on the plot until the outcome", async () => {
    const { host, plot, placeBuildings, build, unmount, settle } = buildInFlight();
    await act(async () => {
      build()!.click();
      build()!.click();
    });
    expect(placeBuildings).toHaveBeenCalledTimes(1);
    // The sheet is gone, as it always was once the building left; the plot still shows what is being built.
    expect(host.querySelector("section")).toBeNull();
    expect(ghost()).toEqual({ type: BuildingType.ResourceWheat, plots: [plot], facing: 0 });
    expect(inFlight("plot", "7:11,10")).toEqual({ type: BuildingType.ResourceWheat, plots: [plot], facing: 0 });
    await settle({ hash: "0x1", block: 9, status: "SUCCEEDED" });
    expect(ghost()).toBeNull();
    expect(inFlight("plot", "7:11,10")).toBeUndefined();
    unmount();
  });

  it("reads Building… on the plot's own sheet while its build is in flight, and cannot send a second", async () => {
    const { placeBuildings, build, draw, unmount, settle } = buildInFlight();
    await act(async () => build()!.click());
    draw(true);
    expect(seenText(build()!)).toBe(words.building);
    expect(build()?.disabled).toBe(true);
    await act(async () => build()!.click());
    expect(placeBuildings).toHaveBeenCalledTimes(1);
    await settle({ hash: "0x1", block: 9, status: "SUCCEEDED" });
    unmount();
  });

  it("says why a refused build did not happen, takes the ghost away and frees the plot", async () => {
    const refused = vi.spyOn(toast, "error").mockImplementation(() => "");
    const { build, pick, draw, unmount, settle } = buildInFlight();
    await act(async () => build()!.click());
    await settle({ hash: "0x1", block: 9, status: "REJECTED", revertReason: "insufficient resource balance" });
    expect(refused.mock.lastCall?.[0]).toBe(sharedWords.revert.insufficientResources);
    expect(ghost()).toBeNull();
    draw(true);
    pick("Farm");
    expect(build()?.disabled).toBe(false);
    unmount();
    refused.mockRestore();
  });

  /**
   * whole-review-2-ui P2-2: an answer to one plot's Build closes only the card that sent it. The real sheet, its send
   * held at the network; the HUD's own close (frontier-selection-sheet) clears whatever plot is selected.
   */
  describe("an answer to a Build that arrives late", () => {
    const heldSend = () => {
      const { store, realm } = realmBoard();
      const built = new Set<number>();
      let answer: (sent: { transaction_hash: string }) => void = () => {};
      const placeBuildings = vi.fn(() => new Promise((resolve) => (answer = resolve)));
      installActiveGameClient({
        connect() {},
        disconnect() {},
        dispose() {},
        actions: { placeBuildings },
        waitForAction: () => Promise.resolve({ hash: "0x1", block: 1, status: "SUCCEEDED" }),
      } as unknown as GameClient);
      const host = document.createElement("div");
      document.body.append(host);
      const root = createRoot(host);
      const select = (col: number | null) =>
        useUIStore
          .getState()
          .setSelectedBuildingHex(col === null ? null : { structureId: 7, innerCol: col, innerRow: 10 });
      const close = () => {
        useUIStore.getState().closeSelectedTile();
        useUIStore.getState().setSelectedBuildingHex(null);
      };
      const stands = (col: number) => built.has(col);
      const Hud = () => {
        const at = useUIStore((state) => state.selectedBuildingHex);
        return (
          <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
            <DrawnSheet look={LIST_LOOK} />
            {at && !stands(at.innerCol) && (
              <BuildSheet realm={realm} plot={{ col: at.innerCol, row: at.innerRow }} onClose={close} />
            )}
          </GameProvider>
        );
      };
      act(() => root.render(<Hud />));
      const build = async () => {
        act(() => cardIn(host, "Farm").click());
        await act(async () => buildButton(host)!.click());
      };
      const selected = () => useUIStore.getState().selectedBuildingHex?.innerCol ?? null;
      const end = () => {
        act(() => root.unmount());
        host.remove();
        select(null);
      };
      return {
        placeBuildings,
        select: (col: number | null) => act(() => select(col)),
        stand: (col: number) => {
          built.add(col);
          act(() => root.render(<Hud />));
        },
        build,
        selected,
        end,
        answer: () => act(async () => answer({ transaction_hash: "0x1" })),
      };
    };

    it("leaves plot B's card open when plot A's answer arrives after B was chosen", async () => {
      const life = heldSend();
      life.select(11);
      await life.build();
      expect(life.placeBuildings).toHaveBeenCalledWith(expect.objectContaining({ hexes: [{ col: 11, row: 10 }] }));
      life.select(12);
      await life.answer();
      expect(life.selected()).toBe(12);
      life.end();
    });

    it("leaves a card opened anew open when the card that sent was closed before the answer", async () => {
      const life = heldSend();
      life.select(11);
      await life.build();
      // A's card closes (the sheet unmounts), then plot B opens its own card.
      life.select(null);
      life.select(12);
      await life.answer();
      expect(life.selected()).toBe(12);
      life.end();
    });

    it("closes a building that stood before its answer, instead of opening the building's own card", async () => {
      const life = heldSend();
      life.select(11);
      await life.build();
      life.stand(11);
      await life.answer();
      expect(life.selected()).toBeNull();
      life.end();
    });

    it("closes the card that sent once the answer arrives while it still shows that plot", async () => {
      const life = heldSend();
      life.select(11);
      await life.build();
      expect(life.selected()).toBe(11);
      await life.answer();
      expect(life.selected()).toBeNull();
      life.end();
    });
  });

  it("turns the ghost by the button and by R, builds on that side, and never turns a place of nature", async () => {
    const { placeBuildings, build, pick, draw, plot, host, unmount, settle } = buildInFlight();
    const turn = () => buttonSeen(host, words.turn);
    const pressR = () => act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "r" })));
    act(() => turn()!.click());
    expect(ghost()).toMatchObject({ type: BuildingType.ResourceWheat, plots: [plot], facing: 1 });
    pressR();
    expect(ghost()?.facing).toBe(2);
    act(() => ghost()?.turn?.(-3));
    expect(ghost()?.facing).toBe(5);
    act(() => ghost()?.turn?.(2));
    expect(ghost()?.facing).toBe(1);
    showList(host);
    pick("Pond");
    expect(turn()).toBeUndefined();
    expect(ghost()?.turn).toBeUndefined();
    pressR();
    expect(ghost()).toMatchObject({ type: BuildingType.Pond, plots: [plot], facing: 0 });
    showList(host);
    pick("Farm");
    await act(async () => build()!.click());
    expect(placeBuildings).toHaveBeenCalledWith(expect.objectContaining({ hexes: [plot], facing: 1 }));
    draw(true);
    expect(ghost()?.facing).toBe(1);
    expect(turn()).toBeUndefined();
    await settle({ hash: "0x1", block: 9, status: "SUCCEEDED" });
    unmount();
  });

  const fact = (key: string, model: string, value: Record<string, unknown>) => ({ model, key, value });
  const labor = (store: ReturnType<typeof realmBoard>["store"], amount: bigint) =>
    store.applyFacts([
      fact("0x75", "ResourceBalance", {
        game_id: 1,
        entity_id: 7,
        resource_type: ResourcesIds.Labor,
        balance: String(amount * RESOURCE_PRECISION_BIGINT),
      }),
    ] as never);

  const open = (
    store: ReturnType<typeof realmBoard>["store"],
    realm: ReturnType<typeof realmBoard>["realm"],
    look = LIST_LOOK,
    pageWidth?: number,
  ) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
          <DrawnSheet look={look} pageWidth={pageWidth} />
          <BuildSheet realm={realm} plot={{ col: 11, row: 10 }} onClose={() => undefined} />
        </GameProvider>,
      ),
    );
    const card = (name: string) => cardIn(host, name);
    const build = () => buildButton(host);
    const close = () => {
      act(() => root.unmount());
      host.remove();
    };
    return { host, card, build, close };
  };

  it.each([
    [0, 1],
    [1, 1],
    [2, 1],
    [2, 2],
    [3, 3],
    [4, 4],
  ])("shows %i/%i Pastures on the grid", (count, cap) => {
    const { store, realm } = realmBoard(cap - 1);
    labor(store, 100000n);
    store.applyFacts([
      fact("0x79", "StructureBuildingsMore", {
        game_id: 1,
        entity_id: 7,
        packed_counts_4: setBuildingCount(BuildingType.Pasture, [0n, 0n, 0n, 0n], count)[3],
      }),
    ] as never);
    const sheet = open(store, realm);
    try {
      const pasture = sheet.card(buildingName(BuildingType.Pasture, true));
      expect(pasture.hasAttribute("data-locked")).toBe(count >= cap);
      expect(pasture.textContent).toContain(`${count}/${cap}`);
    } finally {
      sheet.close();
    }
  });

  it("opens on the realm's first build while it has none, else with nothing picked, and keeps a pick over either", () => {
    const { store, realm } = realmBoard();
    labor(store, 10_000n);
    const pressedOn = (sheet: ReturnType<typeof open>) => namesIn(sheet.host, '[aria-pressed="true"]');
    useUIStore.setState({ wantedBuild: BuildingType.ResourceKnightT1 });
    const first = open(store, realm);
    expect(pressedOn(first)).toEqual([buildingName(BuildingType.ResourceKnightT1, true)]);
    act(() => first.card("Farm").click());
    showList(first.host);
    expect(pressedOn(first)).toEqual(["Farm"]);
    first.close();
    useUIStore.setState({ wantedBuild: null });
    const later = open(store, realm);
    expect(pressedOn(later)).toEqual([]);
    expect(later.build()).toBeUndefined();
    act(() => later.card(buildingName(BuildingType.ResourceLabor, true)).click());
    showList(later.host);
    expect(pressedOn(later)).toEqual([buildingName(BuildingType.ResourceLabor, true)]);
    expect(later.build()?.disabled).toBe(false);
    later.close();
  });

  it("says before Build what the plot gives a farm and what a pond there would give its neighbours", () => {
    const { store, realm } = realmBoard();
    const stand = (col: number, row: number, category: BuildingType) =>
      fact(`0xb${col}${row}`, "Building", {
        game_id: 1,
        structure_id: "7",
        inner_col: col,
        inner_row: row,
        category,
        paused: false,
        labor_paid: "0",
      });
    const gainOf = (place: BuildingType) =>
      store.require("NatureRules", { game_id: 1 }).gains.find((gain) => gain.place === place)!;
    const pond = gainOf(BuildingType.Pond);
    const gain = (sheet: ReturnType<typeof open>) => sheet.host.querySelector("[data-build-does]")?.textContent;
    const boost = (sheet: ReturnType<typeof open>) => sheet.host.querySelector("[data-build-here]")?.textContent;
    const pickIn = (sheet: ReturnType<typeof open>, category: BuildingType) =>
      act(() => sheet.card(buildingName(category, true)).click());

    const bare = open(store, realm);
    pickIn(bare, pond.building);
    expect(boost(bare)).toBeUndefined();
    showList(bare.host);
    pickIn(bare, BuildingType.Pond);
    expect(boost(bare)).toBe(words.places.givesNone);
    bare.close();

    store.applyFacts([stand(12, 10, pond.building)] as never);
    const beside = open(store, realm);
    pickIn(beside, BuildingType.Pond);
    expect(gain(beside)).toBe(formatPercent(pond.gain_bps / 10_000, { signed: true }));
    expect(boost(beside)).toBeUndefined();
    beside.close();

    store.applyFacts([stand(12, 10, BuildingType.Pond)] as never);
    const watered = open(store, realm);
    const plot = { col: 11, row: 10, category: BuildingType.Pond };
    const listed = watered.card(buildingName(plot.category, true)).textContent;
    pickIn(watered, pond.building);
    const farm = store.require("ResourceRule", { game_id: 1, resource_type: ResourcesIds.Wheat }).realm_rate;
    const rate = formatRate((Number(farm) / 1e9) * (1 + pond.gain_bps / 10_000));
    expect(gain(watered)).toBe(rate);
    showList(watered.host);
    const selected = watered.card(buildingName(pond.building, true));
    expect(seenText(selected)).toContain(rate);
    expect(tipOf(selected)).toContain(rate);
    watered.close();
    store.applyFacts([stand(plot.col, plot.row, plot.category)] as never);
    expect(listed).toContain(formatBps(readStanding(store, realm, plot).strengthBps));
  });

  it("folds the list away once a building is picked on a phone, and brings it back on one press", () => {
    const { store, realm } = realmBoard();
    const sheet = open(store, realm, hudLook("frontier", true));
    expect(namesIn(sheet.host)).toContain("Farm");
    act(() => sheet.card("Farm").click());
    expect(namesIn(sheet.host)).toEqual([]);
    expect(sheet.build()?.disabled).toBe(false);
    act(() => buttonSeen(sheet.host, words.places.allBuildings)!.click());
    expect(namesIn(sheet.host, '[aria-pressed="true"]')).toEqual(["Farm"]);
    sheet.close();
  });

  it.each(languages)("shows whole building names on phone, tablet and desktop in %s", async (language) => {
    await chooseLanguage(language);
    try {
      for (const [width, phone] of [
        [360, true],
        [390, true],
        [820, true],
        [1280, false],
        [1440, false],
      ] as const) {
        const { store, realm } = realmBoard();
        const sheet = open(store, realm, hudLook("frontier", phone), width);
        for (const category of nonEmpty(FRONTIER_BUILDING_TYPES)) {
          const name = buildingName(category, true);
          const tile = sheet.card(name);
          expect(seenText(tile)).toContain(name);
          expect(tile.querySelector("[data-cut-words]")).toBeNull();
        }
        sheet.close();
      }
    } finally {
      await chooseLanguage("en");
    }
  });

  it("groups every building by what it makes, each locked one saying the rank it needs", () => {
    const { store, realm } = realmBoard();
    const sheet = open(store, realm);
    const cards = [...sheet.host.querySelectorAll<HTMLElement>("[data-build-card]")];
    const pictures = picturesInFramePlace("sheet", { phone: false });
    expect(pictures).toContain(BUILDING_IMAGES_PATH[BuildingType.Armory]);
    expect(pictures).toContain(BUILDING_IMAGES_PATH[BuildingType.DonkeyStable]);
    expect([...sheet.host.querySelectorAll("[data-build-heading]")].map((heading) => heading.textContent)).toEqual(
      Object.values(words.buildGroups),
    );
    expect(cards.map((card) => card.dataset.buildGroup)).toEqual(
      Object.keys(words.buildGroups).flatMap((group) =>
        FRONTIER_BUILDING_TYPES.filter((category) => buildGroupOf(category) === group).map(() => group),
      ),
    );
    for (const category of nonEmpty(FRONTIER_BUILDING_TYPES)) {
      const tile = sheet.card(buildingName(category, true));
      expect(tile.dataset.buildGroup).toBe(buildGroupOf(category));
      expect(tile.querySelector("[data-cut-words]")).toBeNull();
    }
    for (const category of [BuildingType.ResourceArcherT1, BuildingType.Armory]) {
      const rank = rankName(buildingOpensAtLevel(category));
      const needs = sheet.card(buildingName(category, true)).querySelector("[data-build-needs]");
      expect(needs?.textContent).toBe(rank);
      expect(needs?.getAttribute("aria-label")).toBe(words.requiresRank(rank));
    }
    const pasture = sheet.card(buildingName(BuildingType.Pasture, true));
    expect(
      pasture.querySelector(`[role="img"][aria-label="${words.places.housed("+1% / +2% / +3%", 4)}"]`),
    ).not.toBeNull();
    act(() => sheet.card("Farm").click());
    expect(sheet.host.querySelector("[data-build-does]")?.textContent).toMatch(/^\+[\d,.]+\/(?:s|min)$/);
    expect(sheet.build()?.disabled).toBe(false);

    showList(sheet.host);
    act(() => sheet.card("Range").click());
    showList(sheet.host);
    expect(sheet.card("Range").getAttribute("aria-pressed")).toBe("true");
    expect(refusalIn(sheet.host)).toBe(words.requiresRank(rankName(RealmLevels.City)));
    expect(sheet.build()?.disabled).toBe(true);
    sheet.close();
  });

  it("shows every rank-locked building's rule-row price on its tile, and its rank notice once picked", () => {
    const { store, realm } = realmBoard();
    const sheet = open(store, realm);
    const lockedCategories = FRONTIER_BUILDING_TYPES.filter((category) => buildingOpensAtLevel(category) > 0);

    const rulePricesOf = (category: BuildingType): Price[] => {
      const rule = release.definition.structures.buildings.find((entry) => entry.category === category)!.rule;
      return rule.simple_cost.map(({ resource_type, amount }) => {
        const of = STORE_KINDS.find((store) => FRONTIER_STORES[store].resource === resource_type)! as Price["of"];
        return { of, amount: Number(BigInt(amount) / RESOURCE_PRECISION_BIGINT) };
      });
    };

    for (const category of nonEmpty(lockedCategories)) {
      const expected = rulePricesOf(category);
      const lockedButton = sheet.card(buildingName(category, true));
      expect(lockedButton).toBeDefined();
      for (const { of, amount } of nonEmpty(expected)) {
        const label = `${formatCharge(amount)} ${PRICE_FACES[of].word}`;
        const priceEl = lockedButton.querySelector(`[aria-label="${label}"]`);
        expect(priceEl?.textContent).toBe(formatCharge(amount));
      }
      act(() => lockedButton.click());
      expect(refusalIn(sheet.host)).toBe(`Unlocks at ${rankName(buildingOpensAtLevel(category))}`);
      showList(sheet.host);
      expect(pickedPrice(sheet.host)).toBe(costLine(expected));
      expect(footPrice(sheet.host)).not.toContain(costLine(expected));
    }
    sheet.close();
  });

  it("renders Free instead of a blank price when a building rule has no simple cost", () => {
    const { store, realm } = realmBoard();
    const freeRule = (category: BuildingType) => {
      const rule = store.require("BuildingRule", { game_id: 1, category });
      return fact(`0x6${category}`, "BuildingRule", { ...rule, simple_cost: [] });
    };
    store.applyFacts([freeRule(BuildingType.ResourceWheat), freeRule(BuildingType.ResourceArcherT1)] as never);
    const sheet = open(store, realm);
    expect(sheet.card("Farm").querySelector("[data-build-price]")?.textContent).toBe(words.free);
    act(() => sheet.card("Farm").click());
    showList(sheet.host);
    expect(pickedPrice(sheet.host)).toBe(words.free);

    const rangeButton = sheet.card(buildingName(BuildingType.ResourceArcherT1, true));
    expect(rangeButton.querySelector("[data-build-price]")?.textContent).toBe(words.free);
    act(() => rangeButton.click());
    expect(refusalIn(sheet.host)).toBe(words.requiresRank(rankName(RealmLevels.City)));
    showList(sheet.host);
    expect(pickedPrice(sheet.host)).toBe(words.free);
    sheet.close();
  });

  it.each([0, 3_000])("shows the City shortfall only for an affordable Workshop with %i Labor", (held) => {
    const { store, realm } = realmBoard();
    labor(store, BigInt(held));
    const sheet = open(store, realm);
    act(() => sheet.card(buildingName(BuildingType.ResourceLabor, true)).click());
    const city = configManager
      .getRealmUpgradeCosts(RealmLevels.City)!
      .find(({ resource }) => resource === ResourcesIds.Labor)!;
    const workshop = configManager
      .getBuildingCosts(BuildingType.ResourceLabor)!
      .find(({ resource }) => resource === ResourcesIds.Labor)!;
    expect(sheet.host.textContent?.includes(words.buildingPanel.cityLabor(city.amount + workshop.amount - held))).toBe(
      held >= workshop.amount,
    );
    sheet.close();
  });

  it("offers Build for a Workshop on a realm whose own resources make no labor, as the contract allows on a board", () => {
    const { store, realm } = realmBoard();
    labor(store, 50_000n);
    const workshop = release.definition.structures.buildings.find(
      ({ category }) => category === BuildingType.ResourceLabor,
    )!;
    store.applyFacts([
      fact(`0x6${BuildingType.ResourceLabor}`, "BuildingRule", {
        ...workshop.rule,
        simple_cost: [{ resource_type: ResourcesIds.Labor, amount: String(2_000n * RESOURCE_PRECISION_BIGINT) }],
        category: BuildingType.ResourceLabor,
        game_id: 1,
      }),
    ] as never);
    const sheet = open(store, realm);
    act(() => sheet.card(buildingName(BuildingType.ResourceLabor, true)).click());
    expect(refusalIn(sheet.host)).toBeUndefined();
    expect(sheet.build()?.disabled).toBe(false);
    showList(sheet.host);
    expect(pickedPrice(sheet.host)).toBe("2,000 Labor");
    expect(footPrice(sheet.host)).toContain("2,000 Labor");
    sheet.close();
  });

  it("says on each card what the building does, and marks a risen price with the rule that raised it", () => {
    const { store, realm } = realmBoard();
    const sheet = open(store, atKingdom(realm));
    expect(tipOf(sheet.card("Farm"))).toMatch(/^Farm: Wheat \+[\d,.]+\/(?:s|min)$/);
    expect(tipOf(sheet.card("Pond"))).toBe(`Pond: ${words.raisesBeside("+20%", ["Farm"])}`);
    // No Farm stands on the board yet (the fixture's wheat comes with the realm): its price is its base.
    expect(document.querySelector("[data-price-raised]")).toBeNull();
    const base = sheet.card("Farm").querySelector("[data-build-price]")!.textContent;
    sheet.close();

    store.applyFacts([
      fact("0x72", "StructureBuildings", {
        game_id: 1,
        entity_id: 7,
        ...buildingCounts({ [BuildingType.ResourceWheat]: 2 }),
        population: { current: 2, max: 6 },
      }),
    ] as never);
    const risen = open(store, realm);
    act(() => risen.card("Farm").click());
    showList(risen.host);
    const arrow = document.querySelector("[data-build-price] [data-price-raised]")!;
    expect(arrow.getAttribute("aria-label")).toBe(words.priceRaised("2"));
    expect(tipOf(arrow)).toBe(words.priceRaised("2"));
    expect(risen.card("Farm").querySelector("[data-build-price]")!.textContent).not.toBe(base);
    risen.close();
  });

  it("says on each card what one more gives and its price with the wait or the lack", () => {
    const { store, realm } = realmBoard();
    // No labor yet, growing 100 an hour.
    labor(store, 0n);
    store.applyFacts([
      fact("0x78", "ResourceProduction", {
        remainder: 0,

        game_id: 1,
        entity_id: 7,
        resource_type: ResourcesIds.Labor,
        building_count: 1,
        production_rate: String((100n * RESOURCE_PRECISION_BIGINT) / 3_600n),
        output_amount_left: (1n << 128n) - 1n,
        last_settled_at: 350,
      }),
    ] as never);
    const price = (sheet: ReturnType<typeof open>, name: string) =>
      sheet.card(name).querySelector("[data-build-price]");
    const sheet = open(store, atKingdom(realm));
    expect(sheet.card("Farm").textContent).toMatch(/\+[\d,.]+\/(?:s|min)/);
    expect(price(sheet, "Farm")!.querySelector('[role="img"]')!.getAttribute("aria-label")).toMatch(
      new RegExp(`${words.researchTree.states.short}$`),
    );
    expect(sheet.card("Farm").hasAttribute("data-locked")).toBe(true);
    expect((sheet.card("Farm") as HTMLButtonElement).disabled).toBe(false);
    expect(sheet.card("Farm").textContent).toMatch(/\d+[mhd]/);
    sheet.close();
  });

  it("says how much labor a building needs against what is held, and sends nobody to the map for it", () => {
    const { store, realm } = realmBoard();
    labor(store, 0n);
    // Even in a game whose reveals pay labor, the line is the whole answer: no Explore button (owner, 27 October).
    vi.spyOn(configManager, "paysRevealSupplies").mockReturnValue(true);
    const short = open(store, realm);
    act(() => short.card("Farm").click());
    const shortLine = refusalIn(short.host);
    expect(shortLine).toMatch(/^Needs [\d,]+ Labor, have 0 · /);
    expect(shortLine?.endsWith(words.noProduction)).toBe(true);
    showList(short.host);
    expect(short.card("Farm").textContent).not.toContain(words.noProduction);
    expect(short.build()?.disabled).toBe(true);
    expect(short.host.textContent).not.toContain("Explore");
    short.close();
    vi.restoreAllMocks();
  });
});

it("marks only the resources the realm lacks when a price uses more than one store", () => {
  const { store, realm } = realmBoard();
  const kingdom = atKingdom(realm);
  const balance = (resource: number, amount: bigint) => ({
    model: "ResourceBalance",
    // The fixture's own row keys: one per resource balance of the realm.
    key: resource === ResourcesIds.Labor ? "0x75" : "0x7638",
    value: { game_id: 1, entity_id: 7, resource_type: resource, balance: amount * RESOURCE_PRECISION_BIGINT },
  });
  const stable = store.require("BuildingRule", { game_id: 1, category: BuildingType.DonkeyStable });
  store.applyFacts([
    {
      model: "BuildingRule",
      key: `0x6${BuildingType.DonkeyStable}`,
      value: {
        ...stable,
        simple_cost: [
          { resource_type: ResourcesIds.Essence, amount: 6000n * RESOURCE_PRECISION_BIGINT },
          { resource_type: ResourcesIds.Labor, amount: 1500n * RESOURCE_PRECISION_BIGINT },
        ],
      },
    },
  ]);
  const lines = () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
          <DrawnSheet look={LIST_LOOK} />
          <BuildSheet realm={kingdom} plot={{ col: 11, row: 10 }} onClose={() => undefined} />
        </GameProvider>,
      ),
    );
    const card = cardIn(host, buildingName(BuildingType.DonkeyStable, true));
    const line = (label: string) =>
      card.querySelector(`[aria-label^="${label}"]`)!.getAttribute("aria-label") !== label;
    const state = {
      essence: line("6,000 Essence"),
      labor: line("1,500 Labor"),
    };
    act(() => root.unmount());
    host.remove();
    return state;
  };

  // The owner's realm on 3 November: Labor enough, Essence not.
  store.applyFacts([balance(ResourcesIds.Labor, 100_000n), balance(ResourcesIds.Essence, 2_000n)] as never);
  expect(lines()).toEqual({
    essence: true,
    labor: false,
  });

  store.applyFacts([balance(ResourcesIds.Essence, 12_000n)] as never);
  expect(lines()).toEqual({
    essence: false,
    labor: false,
  });

  // Labor short too: both lines red.
  store.applyFacts([balance(ResourcesIds.Labor, 1_000n), balance(ResourcesIds.Essence, 2_000n)] as never);
  expect(lines()).toEqual({
    essence: true,
    labor: true,
  });
});
