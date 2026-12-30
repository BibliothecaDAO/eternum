import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { layerWord, type MapLayers } from "./map-layers";
import { words } from "@/ui/design-system/kit/words";
import type { OpeningMoment } from "../opening/opening";
import { OpeningProvider } from "../opening/opening-context";
import { PlaceSwitch } from "./surface-deep-switch";

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.clearAllMocks();
});

const rowsOfMenu = () => {
  if (!document.querySelector("[data-surface-deep-switch]"))
    act(() => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());
  return [...document.querySelectorAll<HTMLButtonElement>('[data-surface-deep-switch] [role="tab"]')];
};

const realmTab = () => host.querySelector<HTMLButtonElement>('[data-place-switch] button[aria-label="Realm"]')!;
const placeShown = () => host.querySelector<HTMLElement>("[data-place-switch]")!.dataset.place;

describe("the place switch", () => {
  it("highlights the active layer and switches straight to any unlocked depth", () => {
    const go = vi.fn();
    const onGoSurface = vi.fn();
    const layers: MapLayers = { layers: [0, 1, 2, "deep"], shown: 2, go };
    act(() => root.render(<PlaceSwitch isMapView layers={layers} onGoRealm={vi.fn()} onGoSurface={onGoSurface} />));
    expect(placeShown()).toBe("Hollow");
    expect(rowsOfMenu().map((row) => row.getAttribute("aria-selected"))).toEqual(["false", "false", "true", "false"]);
    const deep = rowsOfMenu()[3]!;
    act(() => deep.click());
    expect(go).toHaveBeenCalledWith("deep");
    const surface = rowsOfMenu()[0]!;
    act(() => surface.click());
    expect(onGoSurface).toHaveBeenCalledTimes(1);
  });

  it("opens the realm with one press of Realm, lights it while the realm stands, and names the map's layer beside it", () => {
    const onGoRealm = vi.fn();
    const layers: MapLayers = { layers: [0, 1], shown: 0, go: vi.fn() };
    const draw = (isMapView: boolean) =>
      act(() =>
        root.render(<PlaceSwitch isMapView={isMapView} layers={layers} onGoRealm={onGoRealm} onGoSurface={vi.fn()} />),
      );
    draw(true);
    expect(realmTab().getAttribute("aria-pressed")).toBe("false");
    act(() => realmTab().click());
    expect(onGoRealm).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-surface-deep-switch]")).toBeNull();
    draw(false);
    expect([realmTab().getAttribute("aria-pressed"), placeShown()]).toEqual(["true", "Realm"]);
    expect(host.querySelector("[data-place-pill]")!.textContent).toBe("Surface");
    expect(rowsOfMenu().map((row) => row.getAttribute("aria-selected"))).toEqual(["false", "false", "false", "false"]);
  });

  it("shows the Surface alone until the realm learns Shrine lore, then every depth, locked until its own lore", () => {
    const layers: MapLayers = { layers: [0], shown: 0, go: vi.fn() };
    const draw = (reached: OpeningMoment[]) =>
      act(() =>
        root.render(
          <OpeningProvider opened={new Set(reached)}>
            <PlaceSwitch isMapView layers={layers} onGoRealm={vi.fn()} onGoSurface={vi.fn()} />
          </OpeningProvider>,
        ),
      );
    draw(["well-lore"]);
    act(() => host.querySelector<HTMLButtonElement>("[data-place-pill]")!.click());
    expect(document.querySelector("[data-surface-deep-switch]")).toBeNull();
    draw(["well-lore", "shrine-lore"]);
    expect(rowsOfMenu().map((row) => [row.getAttribute("aria-label"), row.disabled])).toEqual([
      ["Surface", false],
      ["Veil", true],
      ["Hollow", true],
      ["Deep", true],
    ]);
  });

  it("lists army counts only on unlocked layers and closes on a choice", () => {
    const go = vi.fn();
    const onSwitch = vi.fn();
    const layers: MapLayers = { layers: [0, 1], shown: 0, go };
    act(() =>
      root.render(
        <PlaceSwitch
          isMapView
          layers={layers}
          realm={{ mark: "realm-1" }}
          lines={{
            surface: words.armiesHere(1),
            1: words.armiesHere(0),
            2: words.armiesHere(0),
            3: words.armiesHere(0),
          }}
          onGoRealm={vi.fn()}
          onGoSurface={vi.fn()}
          onSwitch={onSwitch}
        />,
      ),
    );
    const pill = host.querySelector<HTMLButtonElement>("[data-place-pill]")!;
    expect([placeShown(), pill.getAttribute("aria-haspopup")]).toEqual(["Surface", "true"]);
    act(() => pill.click());
    const rows = [...document.querySelectorAll<HTMLButtonElement>('[data-surface-deep-switch] [role="tab"]')];
    expect(rows.map((row) => [row.textContent, row.getAttribute("aria-selected"), row.disabled])).toEqual([
      [layerWord(0) + words.armiesHere(1), "true", false],
      [layerWord(1) + words.armiesHere(0), "false", false],
      [layerWord(2), "false", true],
      [layerWord("deep"), "false", true],
    ]);
    act(() => rows[1]!.click());
    expect(go).toHaveBeenCalledWith(1);
    expect(onSwitch).toHaveBeenCalledTimes(1);
    expect(document.querySelector("[data-surface-deep-switch]")).toBeNull();
  });
});
