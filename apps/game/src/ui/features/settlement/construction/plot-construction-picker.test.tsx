// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/audio/core/AudioManager", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/audio/core/AudioManager")>()),
  AudioManager: { getInstance: () => ({ play: () => Promise.resolve(null) }) },
}));

import { GameProvider } from "@/hooks/context/game-context";
import { type SurfaceAnchor, usePopoverStore } from "@/hooks/store/use-popover-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { SurfaceHost } from "@/ui/design-system/molecules/popover";
import { panelOf } from "@/ui/design-system/molecules/surface-panel-testing";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import { type GameClient, readBuildingTiles } from "@bibliothecadao/eternum";
import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { BuildingType, ResourcesIds, sharedWords } from "@bibliothecadao/types";

import { BLITZ_PLOT, BLITZ_REALM_ID, installBlitzBuildRealm } from "../../../../testing/frontier/blitz-build-fixture";
import { PLAYER } from "../../../../testing/frontier/fixture-game";
import { installLabGame } from "../../../../testing/frontier/fixture-game";
import { PlotConstructionPicker } from "./plot-construction-picker";
import { words } from "@/ui/design-system/kit/words";

afterEach(() => disposeGameSyncSession());

const installPickerGame = (stocked: boolean) => {
  const store = installLabGame("blitz", false);
  installBlitzBuildRealm(store, stocked);
  useUIStore.setState({ useSimpleCost: false, isSpectating: false });
  const placeBuilding = vi.fn(() => Promise.resolve({ transaction_hash: "0x1" }));
  installActiveGameClient({
    connect() {},
    disconnect() {},
    dispose() {},
    actions: { placeBuilding },
    waitForAction: () => Promise.resolve({ hash: "0x1", block: 9, status: "SUCCEEDED" }),
  } as unknown as GameClient);
  return { store, placeBuilding };
};

/** The picker on the realm's plot, as its tiles read it. */
const picker = (store: ReturnType<typeof installLabGame>) => (
  <PlotConstructionPicker
    entityId={BLITZ_REALM_ID}
    spot={BLITZ_PLOT}
    tileManager={readBuildingTiles(store, {} as Parameters<typeof readBuildingTiles>[1], BLITZ_REALM_ID)}
    isCurrentTarget={() => true}
  />
);

/** The real picker on the lab's Blitz realm, drawn alone. */
const openPicker = (stocked: boolean) => {
  const { store, placeBuilding } = installPickerGame(stocked);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: PLAYER } as never}>
        {picker(store)}
      </GameProvider>,
    ),
  );
  const tab = (name: string) =>
    act(() =>
      [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((each) => each.textContent === name)!.click(),
    );
  const tiles = () => [...host.querySelectorAll<HTMLButtonElement>("button[data-building]")];
  const tile = (building: BuildingType) => tiles().find((each) => each.dataset.building === String(building))!;
  const order = () => tiles().map((each) => Number(each.dataset.building));
  const button = (name: string) => [...host.querySelectorAll("button")].find((each) => each.textContent === name);
  const close = () => {
    act(() => root.unmount());
    host.remove();
  };
  return { host, tab, tile, order, button, placeBuilding, close };
};

describe("Blitz's Build on this plot panel", () => {
  it("lays the army a troop type a column, Scouts, Knights, Archers, and a tier a row", () => {
    const panel = openPicker(true);
    panel.tab(words.military);
    const heads = [...panel.host.querySelectorAll('[role="columnheader"]')].map((each) => each.textContent);
    expect(heads).toEqual(["Scouts", "Knights", "Archers"]);
    expect(panel.order()).toEqual([
      BuildingType.ResourcePaladinT1,
      BuildingType.ResourceKnightT1,
      BuildingType.ResourceArcherT1,
      BuildingType.ResourcePaladinT2,
      BuildingType.ResourceKnightT2,
      BuildingType.ResourceArcherT2,
      BuildingType.ResourcePaladinT3,
      BuildingType.ResourceKnightT3,
      BuildingType.ResourceArcherT3,
    ]);
    // A troop building is named by its tier under its type's head, so no name truncates.
    expect(panel.tile(BuildingType.ResourceArcherT3).textContent).toBe("T3");
    panel.close();
  });

  it("lists the economy a row a building, with what one more gives and its cost", () => {
    const panel = openPicker(true);
    panel.tab(words.construction.economic);
    const rows = [...panel.host.querySelectorAll('[role="group"] .ui-row')];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].textContent).toMatch(/^Farm/);
    expect(rows[0].textContent).toMatch(/Wheat \+[\d,.]+\/(?:s|min)/);
    // The building's model artwork and its cost painted, a resource icon with its amount.
    expect(rows[0].querySelector("[data-building-thumbnail]")?.getAttribute("src")).toBe(
      "/images/buildings/construction/farm.png",
    );
    expect(rows[0].querySelector("[data-icon]")?.getAttribute("src")).toContain("/icons/facets/");
    panel.close();
  });
});

describe("the panel hanging from a plot", () => {
  /** A plot low in the middle of a 1267×1014 screen, as the player's report shows it. */
  const PLOT: SurfaceAnchor = { left: 640, right: 640, top: 600, bottom: 600 };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** The picker as the realm view opens it from a plot, in the game's one surface host. */
  const openOnPlot = () => {
    const { store } = installPickerGame(true);
    vi.stubGlobal("innerWidth", 1267);
    vi.stubGlobal("innerHeight", 1014);
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    // The panel's height is its open tab's: the resources' grid stands taller than the economy's rows.
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.textContent?.includes(sharedWords.resourceNames[ResourcesIds.Ironwood]) ? 490 : 380;
    });
    let contentResized = () => {};
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          contentResized = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: PLAYER } as never}>
          <SurfaceHost />
        </GameProvider>,
      ),
    );
    act(() =>
      usePopoverStore.getState().openSurface({ id: "plot-construction", anchor: PLOT, content: picker(store) }),
    );
    const panel = () => panelOf("plot-construction")!;
    const tab = (name: string) => {
      act(() =>
        [...panel().querySelectorAll<HTMLButtonElement>('[role="tab"]')]
          .find((each) => each.textContent === name)!
          .click(),
      );
      act(() => contentResized());
    };
    const close = () => {
      act(() => usePopoverStore.getState().close("plot-construction"));
      act(() => root.unmount());
      host.remove();
    };
    return { panel, tab, close };
  };

  it("stays where it opened when another tab is shorter or taller, so the tabs stay under the pointer", () => {
    const opened = openOnPlot();
    // No room below the plot for the resources' 490 px, so it hangs above it: 600 - 8 - 490.
    expect(opened.panel().style.top).toBe("102px");
    opened.tab(words.construction.economic);
    expect(opened.panel().style.top).toBe("102px");
    opened.tab("Resources");
    expect(opened.panel().style.top).toBe("102px");
    opened.close();
  });
});
