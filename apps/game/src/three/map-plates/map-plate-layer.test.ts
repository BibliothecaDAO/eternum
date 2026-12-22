// @vitest-environment jsdom
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { screen } from "@/testing/screen";
import { gameLayers } from "@/three/game-ui/game-layers";
import type { UiPainter } from "@/three/ui/ui-view";
import { words } from "@/ui/design-system/kit/words";
import { mapLabelDrawing } from "@/ui/features/world/map-labels/map-label-drawing";
import { HUD_COLUMN_MARK } from "../utils/labels/hud-clearance";
import { MapPlateLayer } from "./map-plate-layer";
import type { ArmyPlate, StructurePlate } from "./map-plate-model";

const army: ArmyPlate = {
  kind: "army",
  relation: "enemy",
  owner: "Tamsin",
  homeName: "Niziz",
  troops: { type: "knight", tier: 1, count: 1321 },
  stamina: { current: 60, max: 120, perExplore: 20 },
};

const realm: StructurePlate = {
  kind: "structure",
  relation: "enemy",
  owner: "Tamsin",
  name: "Niziz",
  named: true,
  guards: [
    { type: "knight", tier: 1, count: 300 },
    { type: "paladin", tier: 3, count: 600 },
  ],
  arrivals: [],
  icon: "realm",
};

const PAINTER: UiPainter = {
  moved: (_by, draw) => draw(),
  plate: () => {},
  ring: () => {},
  line: () => {},
  image: () => {},
};

type Box = { x: number; y: number; width: number; height: number };

describe("the map's plate layer, as the world map's managers drive it", () => {
  let page: HTMLDivElement;
  let layer: MapPlateLayer;
  let leave: () => void;
  const drawn: string[] = [];
  const camera = new PerspectiveCamera(50, 800 / 600, 0.1, 100);
  camera.position.set(0, 10, 10);
  camera.lookAt(0, 0, 0);

  const frame = (seen = camera) => {
    layer.update(seen, 800, 600);
    for (const shown of gameLayers.shown) shown.draw(PAINTER);
  };
  const labels = () => [...page.querySelectorAll<HTMLElement>("[data-map-label]")];
  const label = (key: string) => labels().find((each) => each.dataset.mapLabel === key)!;
  const faceIn = (each: HTMLElement) => each.querySelector<HTMLElement>("[data-label-face]")!;
  const labelSaying = (text: string) => labels().find((each) => each.textContent!.includes(text));
  const viewOf = (key: string) => faceIn(label(key)).dataset.labelFace;
  const openLabels = () => labels().filter((each) => faceIn(each).dataset.labelFace === "open");
  const movedPart = (key: string) => label(key).firstElementChild as HTMLElement;
  const isShown = (key: string) => movedPart(key).style.display !== "none";
  const placeOf = (key: string) => {
    const [, x, y] = /translate\(([-\d.]+)px, ?([-\d.]+)px\)/.exec(movedPart(key).style.transform)!;
    return { x: Number(x), y: Number(y) };
  };
  const sizeOf = (key: string) => {
    const { width, height } = faceIn(label(key)).style;
    return { width: parseFloat(width), height: parseFloat(height) };
  };
  const boxOf = (key: string): Box => ({ ...placeOf(key), ...sizeOf(key) });

  beforeEach(() => {
    screen(false);
    vi.stubGlobal("innerWidth", 800);
    vi.stubGlobal("innerHeight", 600);
    giveTestPageAnInterfaceSurface();
    page = document.createElement("div");
    document.body.append(page);
    leave = gameLayers.standIn(page);
    gameLayers.resize({ width: 800, height: 600 });
    const drawing = mapLabelDrawing("frontier");
    layer = new MapPlateLayer({
      ...drawing,
      faceOf: (plate, view, selected) => {
        drawn.push(`${view} ${plate.owner}`);
        return drawing.faceOf(plate, view, selected);
      },
    });
  });

  afterEach(() => {
    layer.dispose();
    leave();
    page.remove();
    vi.unstubAllGlobals();
  });

  it("shows a beast's species and strength without a tier while armies retain theirs", () => {
    const structures = layer.createScope("structure");
    const armies = layer.createScope("army");
    structures.setLabel({
      entityId: 1,
      position: new Vector3(-3, 0, 0),
      plate: {
        ...realm,
        relation: "neutral",
        name: "Ruin",
        named: false,
        place: "Woecrag",
        beast: "Wyvern",
        guards: [{ type: "knight", tier: 1, count: 2800, beast: "wyvern" }],
        icon: "beast-wyvern",
      },
    });
    armies.setLabel({ entityId: 2, position: new Vector3(3, 0, 0), plate: army });
    frame();
    // At rest, its token: the species' portrait and the guard's count, no tier chip; the army's token keeps its tier.
    const beastToken = faceIn(label("structure:1"));
    expect(beastToken.textContent).toBe("2,800");
    expect(beastToken.getAttribute("aria-label")).toBe(`${words.combatMark.blade}, Wyvern 2,800`);
    expect(beastToken.querySelector(`[data-combat-mark="${words.combatMark.blade}"]`)).not.toBeNull();
    expect(label("army:2").textContent).toContain("T1");
    structures.setHover(1);
    frame();
    expect([...label("structure:1").querySelectorAll("[data-label-row]")].map((row) => row.textContent)).toEqual([
      "Woecrag Ruin",
      "Wyvern",
      "2,800",
    ]);
  });

  it("makes a label as wide as its own words, its stamina line within them", () => {
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 1, position: new Vector3(-3, 0, 0), plate: army });
    armies.setLabel({ entityId: 2, position: new Vector3(3, 0, 0), plate: { ...army, stamina: undefined } });
    frame();
    expect(sizeOf("army:1").width).toBe(sizeOf("army:2").width);
    expect(sizeOf("army:1").width).toBeLessThan(120);
  });

  /** A world point on the ground the camera projects to this height on the 800 × 600 view (by bisection). */
  const groundAtScreenY = (screenY: number) => {
    // Projecting needs the camera's matrices, which a layer's frame would otherwise update first.
    camera.updateMatrixWorld();
    let [near, far] = [12, -40];
    for (let step = 0; step < 40; step += 1) {
      const z = (near + far) / 2;
      const y = ((1 - new Vector3(0, 0, z).project(camera).y) / 2) * 600;
      if (y > screenY) near = z;
      else far = z;
    }
    return (near + far) / 2;
  };

  /** A ground point the camera projects to this point of the 800 × 600 view. */
  const groundAt = (screenX: number, screenY: number) => {
    const z = groundAtScreenY(screenY);
    const unit = new Vector3(1, 0, z).project(camera).x * 400 - new Vector3(0, 0, z).project(camera).x * 400;
    return new Vector3((screenX - 400) / unit, 0, z);
  };
  const settle = () => {
    frame();
    frame();
  };
  const gapBetween = (a: Box, b: Box) =>
    Math.max(a.x - b.x - b.width, b.x - a.x - a.width, a.y - b.y - b.height, b.y - a.y - a.height);
  /** Each kept label genuinely readable: shown, opaque (not the transparent yielding rule), clear of every other box. */
  const expectReadable = (kept: string[], others: Box[]) => {
    for (const key of kept) {
      expect([key, isShown(key)]).toEqual([key, true]);
      const apart = [...kept.filter((other) => other !== key).map(boxOf), ...others];
      for (const other of apart) expect(gapBetween(boxOf(key), other)).toBeGreaterThanOrEqual(0);
    }
  };

  it.each([
    ["mid-screen", 330],
    ["under the top bar", 160],
  ])(
    "keeps the own armies and the army in battle readable %s: at rest, one selected (resting, ringed), hovered, with the order line",
    (_where, screenY) => {
      // Four things on neighbouring tiles, about 30px apart on screen as hexes stand at the farthest zoom: two of the
      // player's armies, an enemy army in battle, and a neutral camp between the first two.
      const armies = layer.createScope("army");
      const structures = layer.createScope("structure");
      const camp: StructurePlate = {
        ...realm,
        relation: "neutral",
        owner: "The Vanguard",
        name: "Camp",
        named: false,
        icon: "camp",
      };
      const plates = {
        1: { ...army, relation: "own", owner: "Own A" },
        2: { ...army, relation: "own", owner: "Own B" },
        3: { ...army, owner: "Raider", inBattle: true },
      } as const satisfies Record<number, ArmyPlate>;
      armies.setLabel({ entityId: 1, position: groundAt(400, screenY), plate: plates[1] });
      armies.setLabel({ entityId: 2, position: groundAt(430, screenY), plate: plates[2] });
      armies.setLabel({ entityId: 3, position: groundAt(460, screenY), plate: plates[3] });
      structures.setLabel({ entityId: 4, position: groundAt(415, screenY), plate: camp });
      const kept = ["army:1", "army:2", "army:3"];

      settle();
      // The camp between them is placed with them, clear of them all (owner, 28 October 2026: "I think we need to see
      // the enemy label most of the time").
      expect(isShown("structure:4")).toBe(true);
      expectReadable(kept, [boxOf("structure:4")]);

      // Own A selected: it rests as its token, ringed; no plate opens (owner, 2026-10-20: "on army select i want to
      // remove this panel"). All three stay readable.
      layer.setSelected(1);
      settle();
      expect([viewOf("army:1"), label("army:1").dataset.selected]).toEqual(["token", "true"]);
      expectReadable(kept, []);

      // The Raider hovered: its plate opens (owner, 28 October 2026: "again on desktop the hover label disappears at a
      // certain zoom level"); Own A and Own B stay readable, clear of it, or step aside under it where it had no room.
      armies.setHover(3);
      settle();
      expect(viewOf("army:3")).toBe("open");
      const raider = boxOf("army:3");
      expectReadable(
        ["army:1", "army:2"].filter((key) => isShown(key)),
        [raider],
      );
      armies.clearHover();
      settle();

      // The order line beside Own B's tile: it keeps clear of them all.
      const line = { width: 89, height: 52 };
      const at = layer.placeOrderLine({ at: placeOf("army:2"), size: line });
      settle();
      expect(at).not.toBeNull();
      expectReadable(kept, [{ ...at!, ...line }]);
    },
  );

  it.each([160, 330])(
    "keeps three kept armies in a 30px triangle readable after one is selected, at y %s (review-token-anchor-4)",
    (y) => {
      const armies = layer.createScope("army");
      const plates = [0, 1, 2].map((index) => ({ ...army, relation: "own" as const, owner: `Own ${index}` }));
      [
        [400, y],
        [430, y],
        [415, y + 26],
      ].forEach(([x, sy], index) =>
        armies.setLabel({ entityId: index + 1, position: groundAt(x, sy), plate: plates[index] }),
      );
      settle();
      layer.setSelected(1);
      settle();
      expectReadable(
        plates.map((_, index) => `army:${index + 1}`),
        [],
      );
    },
  );

  it("draws every thing as its token right over it, and follows the thing as it moves", () => {
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(0, 0, 0), plate: army });
    frame();
    expect(viewOf("army:2")).toBe("token");
    const first = placeOf("army:2");
    expect(first.x).toBe(Math.round(400 - sizeOf("army:2").width / 2));

    armies.setLabel({ entityId: 2, position: new Vector3(2, 0, 0), plate: army });
    frame();
    expect(placeOf("army:2").x).toBeGreaterThan(first.x);
    expect(isShown("army:2")).toBe(true);
  });

  it("opens the hovered thing's plate in its token's place; a selected one rests as its token, ringed", () => {
    const structures = layer.createScope("structure");
    structures.setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: realm });
    frame();
    expect(viewOf("structure:1")).toBe("token");
    const token = boxOf("structure:1");

    structures.setHover(1);
    frame();
    // Opened: the token gives way to the plate, standing on the token's foot, its slots in attack order.
    expect(viewOf("structure:1")).toBe("open");
    expect(label("structure:1").textContent).toContain("›");
    const plate = boxOf("structure:1");
    // On the token's foot, its middle over the token's (to the pixel each was rounded to).
    expect(Math.abs(plate.x + plate.width / 2 - (token.x + token.width / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs(plate.y + plate.height - (token.y + token.height))).toBeLessThanOrEqual(1);

    structures.clearHover();
    frame();
    expect(viewOf("structure:1")).toBe("token");

    // Selected, it goes back to rest: its token, ringed; its detail is the HUD's panel.
    layer.setSelected(1);
    frame();
    expect([viewOf("structure:1"), label("structure:1").dataset.selected]).toEqual(["token", "true"]);
    // Hovered again, it opens, still ringed.
    structures.setHover(1);
    frame();
    expect([viewOf("structure:1"), label("structure:1").dataset.selected]).toEqual(["open", "true"]);
  });

  // The owner's gesture, in both modes' one layer: point at a thing (its plate opens), click it with the pointer still
  // on it (it goes back to rest), then leave it and come back (it opens again).
  for (const [namespace, plate] of [
    ["structure", realm],
    ["army", army],
  ] as const) {
    it(`rests a hovered ${namespace} once selected while the pointer stays on it, and opens it again on the next hover`, () => {
      const scope = layer.createScope(namespace);
      scope.setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate });
      const opened = () => viewOf(`${namespace}:1`) === "open";
      scope.setHover(1);
      frame();
      expect(opened()).toBe(true);

      layer.setSelected(1);
      frame();
      expect(opened()).toBe(false);
      expect(label(`${namespace}:1`).dataset.selected).toBe("true");
      // The pointer moves on the same thing: it stays at rest.
      scope.setHover(1);
      frame();
      expect(opened()).toBe(false);

      // It leaves, and comes back: the plate opens, still ringed.
      scope.clearHover();
      frame();
      expect(opened()).toBe(false);
      scope.setHover(1);
      frame();
      expect(opened()).toBe(true);
      expect(label(`${namespace}:1`).dataset.selected).toBe("true");
    });
  }

  it("leaves a selected army at rest while another tile is hovered, and opens its plate, home and stamina, on hover", () => {
    const armies = layer.createScope("army");
    const structures = layer.createScope("structure");
    armies.setLabel({
      entityId: 2,
      position: new Vector3(0, 0, 0),
      plate: { ...army, owner: "clientlane", homeName: "Stolsli" },
    });
    structures.setLabel({ entityId: 1, position: new Vector3(3, 0, 0), plate: realm });
    layer.setSelected(2);
    structures.setHover(1);
    frame();
    expect(openLabels().map((each) => each.dataset.mapLabel)).toEqual(["structure:1"]);

    structures.clearHover();
    armies.setHover(2);
    frame();
    // Its stamina on its own row under its troops: three rows, the last its exact reading.
    const rows = [...label("army:2").querySelectorAll("[data-label-row]")];
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain("Stolsli");
    expect(rows[2].textContent).toBe("60/120");
  });

  it("drops the labels of things no longer placed, and only its own scope's", () => {
    const armies = layer.createScope("army");
    const structures = layer.createScope("structure");
    armies.setLabel({ entityId: 2, position: new Vector3(-3, 0, 0), plate: army });
    armies.setLabel({
      entityId: 4,
      position: new Vector3(3, 0, 0),
      plate: { ...army, troops: { ...army.troops, count: 77 } },
    });
    structures.setLabel({ entityId: 2, position: new Vector3(0, 0, 3), plate: realm });
    frame();
    expect(labels()).toHaveLength(3);

    armies.retainOnly([2]);
    frame();
    expect(labelSaying("77")).toBeUndefined();
    expect(labelSaying("1,321")).toBeDefined();
    expect(labels()).toHaveLength(2);
  });

  it("hides its labels while another scene is on screen", () => {
    layer.createScope("structure").setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: realm });
    frame();
    layer.setVisible(false);
    expect(labels()).toEqual([]);
    layer.setVisible(true);
    expect(labels()).toHaveLength(1);
  });

  it("leaves the map bare while the season ends over it", () => {
    layer.createScope("structure").setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: realm });
    frame();
    useSeasonEndingStore.setState({ phase: "mistHolds" });
    frame();
    expect(labels()).toEqual([]);
    useSeasonEndingStore.setState(useSeasonEndingStore.getInitialState());
    frame();
    expect(labels()).toHaveLength(1);
  });

  it("moves its labels when the camera's projection changes and its place does not", () => {
    layer.createScope("structure").setLabel({ entityId: 1, position: new Vector3(2, 0, 0), plate: realm });
    frame();
    const before = placeOf("structure:1");
    const zoomed = camera.clone();
    zoomed.zoom = 2;
    zoomed.updateProjectionMatrix();
    frame(zoomed);
    expect(placeOf("structure:1")).not.toEqual(before);
  });

  it("places its labels with the camera that drew the last frame, not one moved since and not yet drawn", () => {
    layer.createScope("army").setLabel({ entityId: 2, position: new Vector3(2, 0, 0), plate: army });
    frame();
    const before = placeOf("army:2");
    camera.position.x += 4;
    camera.updateMatrixWorld();
    layer.placeOrderLine({ at: { x: 40, y: 40 }, size: { width: 80, height: 40 } });
    const beforeTheDraw = placeOf("army:2");
    camera.position.x -= 4;
    camera.updateMatrixWorld();
    expect(beforeTheDraw).toEqual(before);
  });

  it("steps a token beside a HUD column it would reach under", () => {
    const column = document.createElement("aside");
    Object.entries(HUD_COLUMN_MARK).forEach(([name, value]) => column.setAttribute(name, value));
    column.getBoundingClientRect = () =>
      ({ x: 0, y: 0, left: 0, width: 390, right: 390, top: 0, height: 600, bottom: 600 }) as DOMRect;
    document.body.append(column);
    try {
      // Its thing on the open map 10px right of the column: its token would reach under it, so it stands beside it.
      layer.createScope("structure").setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: realm });
      frame();
      expect(placeOf("structure:1").x).toBe(390);
    } finally {
      column.remove();
    }
  });

  it("places the order line beside its tile, and the token it covers steps aside until it goes", () => {
    layer.createScope("structure").setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: realm });
    frame();
    const { y } = placeOf("structure:1");
    const at = layer.placeOrderLine({ at: { x: 400, y: y - 30 }, size: { width: 80, height: 40 } });
    frame();
    expect(at).toEqual({ x: 412, y: y - 4 });
    expect(isShown("structure:1")).toBe(false);

    layer.placeOrderLine(null);
    frame();
    expect(isShown("structure:1")).toBe(true);
  });

  it("draws again only the label whose tile is hovered, not every label on the map", () => {
    const armies = layer.createScope("army");
    ["Oren", "Tamsin", "Ysolde"].forEach((owner, index) =>
      armies.setLabel({ entityId: index + 1, position: new Vector3(index * 3 - 3, 0, 0), plate: { ...army, owner } }),
    );
    frame();
    drawn.length = 0;

    armies.setHover(2);
    frame();
    expect(drawn).toEqual(["open Tamsin"]);
    expect(viewOf("army:2")).toBe("open");
  });

  it("moves a marching army's label each frame without drawing it again", () => {
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(0, 0, 0), plate: army });
    frame();
    const before = placeOf("army:2");
    drawn.length = 0;

    armies.setPosition(2, new Vector3(2, 0, 0));
    frame();
    expect(placeOf("army:2")).not.toEqual(before);
    expect(drawn).toEqual([]);
    // A thing with no label has nothing to move.
    armies.setPosition(9, new Vector3(1, 0, 0));
    frame();
    expect(labels()).toHaveLength(1);
  });

  it("keeps a hovered plate with no room beside the HUD's columns closed, and opens it once the room is there", () => {
    const columns = [0, 440].map((x) => {
      const column = document.createElement("aside");
      Object.entries(HUD_COLUMN_MARK).forEach(([name, value]) => column.setAttribute(name, value));
      column.getBoundingClientRect = () =>
        ({ x, y: 0, width: 360, height: 600, left: x, right: x + 360, top: 0, bottom: 600 }) as DOMRect;
      document.body.append(column);
      return column;
    });
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: army });
    armies.setHover(1);
    settle();
    expect(viewOf("army:1")).toBe("token");
    columns.forEach((column) => column.remove());
    armies.setPosition(1, new Vector3(0.01, 0, 0));
    settle();
    expect(viewOf("army:1")).toBe("open");
  });
});
