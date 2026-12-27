import { configManager } from "@bibliothecadao/eternum";
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSeasonEndingStore } from "@/hooks/store/use-season-ending-store";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { drawInterfaceFrame } from "@/testing/drawn-frame";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { screen } from "@/testing/screen";
import { holdFightFigures, letGoOfAllFights, useFightHoldStore } from "@/three/combat/fight-hold";
import { gameLayers } from "@/three/game-ui/game-layers";
import { words } from "@/ui/design-system/kit/words";
import { nonEmpty } from "@/testing/non-empty";
import { mapLabelDrawing } from "@/ui/features/world/map-labels/map-label-drawing";
import { getHexForWorldPosition, getWorldPositionForHex } from "../utils";
import { HUD_COLUMN_MARK } from "../utils/labels/hud-clearance";
import { column } from "@/three/ui/ui-node";
import { useFoeBlockStore } from "./foe-block";
import { useMapKeyStore } from "./map-keys";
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

type Box = { x: number; y: number; width: number; height: number };

describe("the map's plate layer, as the world map's managers drive it", () => {
  let page: HTMLDivElement;
  let layer: MapPlateLayer;
  let leave: () => void;
  const camera = new PerspectiveCamera(50, 800 / 600, 0.1, 100);
  camera.position.set(0, 10, 10);
  camera.lookAt(0, 0, 0);

  const frame = (seen = camera) => {
    layer.update(seen, 800, 600);
    drawInterfaceFrame();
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
  const numberOf = (key: string) => {
    const number = label(key).querySelector<HTMLElement>("[data-count]") ?? faceIn(label(key));
    const at = placeOf(key);
    for (let each = number; each !== movedPart(key); each = each.parentElement!) {
      at.x += parseFloat(each.style.left || "0");
      at.y += parseFloat(each.style.top || "0");
    }
    return { x: at.x + parseFloat(number.style.width) / 2, y: at.y + parseFloat(number.style.height) / 2 };
  };

  beforeEach(() => {
    screen(false);
    vi.stubGlobal("innerWidth", 800);
    vi.stubGlobal("innerHeight", 600);
    giveTestPageAnInterfaceSurface();
    page = document.createElement("div");
    document.body.append(page);
    leave = gameLayers.standIn(page);
    gameLayers.resize({ width: 800, height: 600 });
    layer = new MapPlateLayer(mapLabelDrawing("frontier"));
  });

  afterEach(() => {
    useMapKeyStore.getState().stand(null);
    layer.dispose();
    leave();
    page.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("tells where a plate stands in the page's own pixels, as it is drawn, whatever the interface's scale", () => {
    const scale = 0.71;
    vi.spyOn(gameLayers, "scale", "get").mockReturnValue(scale);
    layer.createScope("army").setLabel({ entityId: 2, position: new Vector3(3, 0, 2), plate: army });
    frame();
    const [told] = nonEmpty(layer.platesOnScreen());
    const drawn = { x: placeOf("army:2").x * scale, y: placeOf("army:2").y * scale, ...sizeOf("army:2") };
    expect(Math.abs(told.x - drawn.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(told.y - drawn.y)).toBeLessThanOrEqual(1);
    expect({ width: told.width, height: told.height }).toEqual({ width: drawn.width, height: drawn.height });
  });

  it("tells where two crowded counts were slid to, not where their armies stand", () => {
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(0, 0, 0), plate: { ...army, relation: "own" } });
    armies.setLabel({ entityId: 3, position: new Vector3(0.3, 0, 0), plate: { ...army, relation: "own" } });
    frame();
    const told = nonEmpty(layer.platesOnScreen());
    expect(told).toHaveLength(2);
    for (const id of ["army:2", "army:3"]) {
      const drawn = boxOf(id);
      expect(told.some(({ x, y }) => Math.abs(x - drawn.x) <= 1 && Math.abs(y - drawn.y) <= 1)).toBe(true);
    }
  });

  it("stands a key under the army it is for, until the key goes or a fight stands on the map", () => {
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(0, 0, 0), plate: { ...army, relation: "own" } });
    const key = () => page.querySelector<HTMLElement>("[data-key-asked]");
    const piece = column([], { width: 116, height: 36, element: { tag: "div", attributes: { "data-key-asked": "" } } });
    useMapKeyStore.getState().stand({ armyId: 2, piece });
    frame();
    expect(key()).not.toBeNull();
    holdFightFigures([2, 7]);
    frame();
    expect(key()).toBeNull();
    letGoOfAllFights();
    frame();
    expect(key()).not.toBeNull();
    useMapKeyStore.getState().stand(null);
    frame();
    expect(key()).toBeNull();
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
    frame(seenFrom(1.6));
    const beastToken = faceIn(label("structure:1"));
    expect(beastToken.textContent).toBe("2,800");
    expect(beastToken.getAttribute("aria-label")).toBe(`${words.combatMark.blade}, Wyvern 2,800`);
    expect(beastToken.querySelector(`[data-combat-mark="${words.combatMark.blade}"]`)).not.toBeNull();
    expect(label("army:2").textContent).toContain("T1");
    expect(label("structure:1").hasAttribute("data-at-feet")).toBe(true);
    expect(label("army:2").hasAttribute("data-at-feet")).toBe(false);
    structures.setHover(1);
    frame(seenFrom(1.6));
    expect([...label("structure:1").querySelectorAll("[data-label-row]")].map((row) => row.textContent)).toEqual([
      "Woecrag Ruin",
      "Wyvern",
      "2,800",
    ]);
  });

  const groundAtScreenY = (screenY: number) => {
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
  const expectReadable = (kept: string[], others: Box[]) => {
    for (const key of nonEmpty(kept)) {
      expect([key, isShown(key)]).toEqual([key, true]);
      const apart = [...kept.filter((other) => other !== key).map(boxOf), ...others];
      expect(nonEmpty(apart).filter((other) => gapBetween(boxOf(key), other) < 0)).toEqual([]);
    }
  };

  it.each([
    ["mid-screen", 330],
    ["under the top bar", 160],
  ])(
    "keeps the own armies and the army in battle readable %s: at rest, one selected (resting, ringed), hovered, with the order line",
    (_where, screenY) => {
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
      expect(isShown("structure:4")).toBe(true);
      expectReadable(kept, [boxOf("structure:4")]);

      layer.setSelected(1);
      settle();
      expect([viewOf("army:1"), label("army:1").dataset.selected]).toEqual(["token", "true"]);
      expectReadable(kept, []);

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

      const line = { width: 89, height: 52 };
      const at = layer.placeOrderLine({ at: placeOf("army:2"), size: line, foot: 600 });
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

  const seenFrom = (zoom: number) => {
    const seen = camera.clone();
    seen.zoom = zoom;
    seen.updateProjectionMatrix();
    return seen;
  };
  const untiered = { ...army, troops: { ...army.troops, tier: null } };

  it.each([0.4, 0.5, 0.6, 0.75, 0.9, 1.1, 1.35, 1.7, 2.1, 2.5, 3.2, 4])(
    "picks a count's own tile where its number is pressed, a thumb's slip off its middle, at zoom %f",
    (zoom) => {
      const seen = seenFrom(zoom);
      const hex = { col: 0, row: 0 };
      const armies = layer.createScope("army");
      const tilePressedAt = (x: number, y: number) => {
        const away = new Vector3((x / 800) * 2 - 1, 1 - (y / 600) * 2, 0.5).unproject(seen).sub(seen.position);
        const { col, row } = getHexForWorldPosition(
          seen.position.clone().addScaledVector(away, -seen.position.y / away.y),
        );
        return { col, row };
      };
      for (const relation of ["own", "enemy"] as const) {
        armies.setLabel({ entityId: 2, position: getWorldPositionForHex(hex), plate: { ...untiered, relation } });
        frame(seen);
        const number = numberOf("army:2");
        for (const [dx, dy] of [
          [0, 0],
          [-3, 0],
          [3, 0],
          [0, -3],
          [0, 3],
        ] as const)
          expect(tilePressedAt(number.x + dx, number.y + dy)).toEqual(hex);
      }
    },
  );

  it.each([0.5, 1, 2.5])(
    "stands a fight's forecast at the height of the count it takes the place of, at zoom %f",
    (zoom) => {
      const seen = seenFrom(zoom);
      const armies = layer.createScope("army");
      armies.setLabel({ entityId: 2, position: new Vector3(-2, 0, 0), plate: { ...untiered, relation: "own" } });
      armies.setLabel({ entityId: 3, position: new Vector3(2, 0, 0), plate: untiered });
      frame(seen);
      const { y, height } = boxOf("army:2");
      const part = (name: string) =>
        column([], { width: 60, height: 20, element: { tag: "div", attributes: { "data-part": name } } });
      useFoeBlockStore
        .getState()
        .stand({ ownId: 2, foeId: 3, line: part("line"), key: part("key"), tag: part("tag"), ownTag: part("own") });
      frame(seen);
      const own = page.querySelector<HTMLElement>('[data-foe-block="ownTag"]')!;
      const ownBottom = parseFloat(own.style.top) + 20;
      useFoeBlockStore.getState().stand(null);
      expect(Math.abs(ownBottom - (y + height))).toBeLessThanOrEqual(1);
    },
  );

  it("opens the hovered thing's plate in its token's place; a selected one rests as its token, ringed", () => {
    const structures = layer.createScope("structure");
    structures.setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: realm });
    frame();
    expect(viewOf("structure:1")).toBe("token");
    const token = boxOf("structure:1");

    structures.setHover(1);
    frame();
    expect(viewOf("structure:1")).toBe("open");
    expect(label("structure:1").textContent).toContain("›");
    const plate = boxOf("structure:1");
    expect(Math.abs(plate.x + plate.width / 2 - (token.x + token.width / 2))).toBeLessThanOrEqual(1);
    expect(Math.abs(plate.y + plate.height - (token.y + token.height))).toBeLessThanOrEqual(1);

    structures.clearHover();
    frame();
    expect(viewOf("structure:1")).toBe("token");

    layer.setSelected(1);
    frame();
    expect([viewOf("structure:1"), label("structure:1").dataset.selected]).toEqual(["token", "true"]);
    structures.setHover(1);
    frame();
    expect([viewOf("structure:1"), label("structure:1").dataset.selected]).toEqual(["open", "true"]);
  });

  it("rests a hovered camp under the top bar as one still token, frame after frame", () => {
    const camp: StructurePlate = { ...realm, name: "Camp", named: false, beast: "Troll", icon: "camp" };
    const withGuard = (count: number): StructurePlate => ({ ...camp, guards: [{ type: "knight", tier: 1, count }] });
    const structures = layer.createScope("structure");
    const labelPointUnderTheBar = new Vector3(0, 5.6, 0);
    structures.setLabel({ entityId: 1, position: labelPointUnderTheBar, plate: withGuard(901) });
    frame();
    const atRest = placeOf("structure:1");
    structures.setHover(1);
    const seen = [900, 899, 898, 897].map((count) => {
      structures.setLabel({ entityId: 1, position: labelPointUnderTheBar, plate: withGuard(count) });
      frame();
      return { view: viewOf("structure:1"), at: placeOf("structure:1") };
    });
    expect(seen).toEqual(seen.map(() => ({ view: "token", at: atRest })));
  });

  it("keeps the hovered thing's plate closed while a victory is told, and opens it after", () => {
    const structures = layer.createScope("structure");
    structures.setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: realm });
    structures.setHover(1);
    frame();
    expect(viewOf("structure:1")).toBe("open");
    useFightHoldStore.setState({ isVictoryTold: true });
    frame();
    expect(viewOf("structure:1")).toBe("token");
    useFightHoldStore.setState({ isVictoryTold: false });
    frame();
    expect(viewOf("structure:1")).toBe("open");
  });

  it("keeps the hovered thing's plate closed while details are open beside the map, and opens it once they close", () => {
    const structures = layer.createScope("structure");
    structures.setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: realm });
    structures.setHover(1);
    frame();
    expect(viewOf("structure:1")).toBe("open");
    useUIStore.getState().setDetailsOpen(true);
    frame();
    expect(viewOf("structure:1")).toBe("token");
    useUIStore.getState().setDetailsOpen(false);
    frame();
    expect(viewOf("structure:1")).toBe("open");
  });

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
      scope.setHover(1);
      frame();
      expect(opened()).toBe(false);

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
    const rows = [...label("army:2").querySelectorAll("[data-label-row]")];
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain("Stolsli");
    expect(rows[2].textContent).toBe("60/120");
  });

  describe("a fighter falling on the map", () => {
    const at = new Vector3(0, 0, 0);
    const guard = { type: "knight", tier: 1, count: 900 } as const;
    const camp: StructurePlate = {
      ...realm,
      name: "Camp",
      named: false,
      beast: "Troll",
      icon: "camp",
      guards: [guard],
    };
    const emptied: StructurePlate = { ...camp, guards: [] };
    const count = (key: string) => label(key).querySelector("[data-count]")?.textContent;

    it("reads 0 from the fatal blow until its fight is over, then leaves with what stood there", () => {
      const sites = layer.createScope("structure");
      sites.setLabel({ entityId: 5, position: at, plate: camp });
      frame();
      expect(count("structure:5")).toBe("900");
      layer.standFallen(5);
      sites.setLabel({ entityId: 5, position: at, plate: emptied });
      frame();
      expect(count("structure:5")).toBe("0");
      sites.removeLabel(5);
      frame();
      expect(count("structure:5")).toBe("0");
      layer.letFallenLeave(5);
      frame();
      expect(labels()).toEqual([]);
    });

    it("gives a place that still stands its token back once the fight is over", () => {
      const sites = layer.createScope("structure");
      sites.setLabel({ entityId: 5, position: at, plate: camp });
      layer.standFallen(5);
      sites.setLabel({ entityId: 5, position: at, plate: emptied });
      layer.letFallenLeave(5);
      frame();
      expect(count("structure:5")).toBeUndefined();
      expect(viewOf("structure:5")).toBe("token");
    });

    it("tells the guards still standing when only one of a place's guards falls", () => {
      const places = layer.createScope("structure");
      places.setLabel({ entityId: 5, position: at, plate: { ...camp, guards: [{ ...guard, count: 300 }, guard] } });
      layer.standFallen(5);
      places.setLabel({ entityId: 5, position: at, plate: { ...camp, guards: [{ ...guard, count: 0 }, guard] } });
      frame();
      expect(count("structure:5")).toBe("900");
      layer.standFallen(5);
      frame();
      expect(count("structure:5")).toBe("0");
    });

    it("reads 0 at the blow of the player's own attack too, whose site left the game before it landed", () => {
      const sites = layer.createScope("structure");
      sites.setLabel({ entityId: 5, position: at, plate: camp });
      holdFightFigures([5, 7]);
      sites.removeLabel(5);
      frame();
      expect(count("structure:5")).toBe("900");
      layer.standFallen(5);
      frame();
      expect(count("structure:5")).toBe("0");
      layer.letFallenLeave(5);
      letGoOfAllFights();
      frame();
      expect(labels()).toEqual([]);
    });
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

  const askedKey = () => page.querySelector<HTMLElement>("[data-key-asked]");
  const keyPiece = () =>
    column([], { width: 116, height: 36, element: { tag: "div", attributes: { "data-key-asked": "" } } });

  const keyAt = (side: "left" | "top") => {
    let at = 0;
    expect(askedKey()).not.toBeNull();
    for (let each = askedKey(); each && each !== page; each = each.parentElement)
      at += parseFloat(each.style[side] || "0");
    return at;
  };
  const keyLeft = () => keyAt("left");

  it("takes a finger on its key, and lets one beside the key through to the map", () => {
    layer
      .createScope("army")
      .setLabel({ entityId: 2, position: new Vector3(0, 0, 0), plate: { ...army, relation: "own" } });
    const button = column([], {
      width: 116,
      height: 44,
      element: { tag: "button", press: () => {}, attributes: { "data-key-asked": "" } },
    });
    useMapKeyStore.getState().stand({ armyId: 2, piece: button });
    frame();
    expect(askedKey()!.style.pointerEvents).toBe("auto");
    const surfaces = [...page.querySelectorAll<HTMLElement>("*")].filter(
      (each) => each.contains(askedKey()) && each !== askedKey(),
    );
    expect(nonEmpty(surfaces).filter(({ style }) => style.pointerEvents === "auto")).toEqual([]);
    useMapKeyStore.getState().stand(null);
  });

  it("stands a key clear of what the interface's side columns draw, and in the room they leave open", () => {
    layer
      .createScope("army")
      .setLabel({ entityId: 2, position: new Vector3(0, 0, 0), plate: { ...army, relation: "own" } });
    useMapKeyStore.getState().stand({ armyId: 2, piece: keyPiece() });
    frame();
    const under = { x: keyAt("left"), y: keyAt("top") };
    const rail = document.createElement("aside");
    Object.entries(HUD_COLUMN_MARK).forEach(([name, value]) => rail.setAttribute(name, value));
    rail.getBoundingClientRect = () =>
      ({ x: 0, y: 0, width: under.x + 30, height: 600, left: 0, right: under.x + 30, top: 0, bottom: 600 }) as DOMRect;
    document.body.append(rail);
    layer.placeOrderLine(null);
    expect({ x: keyAt("left"), y: keyAt("top") }).toEqual(under);
    const panel = document.createElement("section");
    panel.getBoundingClientRect = rail.getBoundingClientRect;
    rail.append(panel);
    layer.placeOrderLine(null);
    rail.remove();
    expect(keyAt("left")).toBeGreaterThanOrEqual(under.x + 30);
    expect(keyAt("top")).toBeLessThan(under.y);
    useMapKeyStore.getState().stand(null);
  });

  it("takes its keys down with the map, before another frame is drawn, and stands them again on the way back", () => {
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(0, 0, 0), plate: { ...army, relation: "own" } });
    useMapKeyStore.getState().stand({ armyId: 2, piece: keyPiece() });
    frame();
    expect(askedKey()).not.toBeNull();
    layer.setVisible(false);
    expect(askedKey()).toBeNull();
    layer.setVisible(true);
    frame();
    expect(askedKey()).not.toBeNull();
    useMapKeyStore.getState().stand(null);
  });

  it("takes a fight's block down with the map, and once the foe leaves the screen", () => {
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(-2, 0, 0), plate: { ...army, relation: "own" } });
    armies.setLabel({ entityId: 3, position: new Vector3(2, 0, 0), plate: army });
    const part = () => column([], { width: 60, height: 20 });
    useFoeBlockStore.getState().stand({ ownId: 2, foeId: 3, line: part(), key: part(), tag: part(), ownTag: part() });
    frame();
    const block = () => page.querySelector("[data-foe-block]");
    expect(block()).not.toBeNull();
    layer.setVisible(false);
    expect(block()).toBeNull();
    layer.setVisible(true);
    frame();
    expect(block()).not.toBeNull();
    armies.setPosition(3, new Vector3(60, 0, 0));
    frame();
    expect(block()).toBeNull();
    useFoeBlockStore.getState().stand(null);
  });

  describe.each([
    {
      does: "walks",
      start: (walking: Set<number>) => void walking.add(2),
      stop: (walking: Set<number>) => void walking.clear(),
    },
    {
      does: "fights",
      start: () => void holdFightFigures([2, 3]),
      stop: () => letGoOfAllFights(),
    },
  ])("while the army $does", ({ start, stop }) => {
    const walking = new Set<number>();
    const attack = () => page.querySelector('[data-foe-block="key"]');

    beforeEach(() => {
      vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
      walking.clear();
      layer.followMoves((id) => walking.has(Number(id)));
      const armies = layer.createScope("army");
      armies.setLabel({ entityId: 2, position: new Vector3(-2, 0, 0), plate: { ...army, relation: "own" } });
      armies.setLabel({ entityId: 3, position: new Vector3(2, 0, 0), plate: army });
    });

    afterEach(() => useFoeBlockStore.getState().stand(null));

    it.each([
      { name: "Refill", stand: () => useMapKeyStore.getState().stand({ armyId: 2, piece: keyPiece() }), key: askedKey },
      {
        name: "Enter",
        stand: () => useMapKeyStore.getState().stand({ armyId: 2, beside: { col: 0, row: 0 }, piece: keyPiece() }),
        key: askedKey,
      },
      {
        name: "Attack",
        stand: () => {
          const part = () => column([], { width: 60, height: 20 });
          useFoeBlockStore
            .getState()
            .stand({ ownId: 2, foeId: 3, line: part(), key: part(), tag: part(), ownTag: part() });
        },
        key: attack,
      },
    ])("stands no $name, keeps the army's count, and stands the key again by itself", ({ stand, key }) => {
      stand();
      frame();
      expect(key()).not.toBeNull();
      start(walking);
      layer.placeOrderLine(null);
      frame();
      expect(key()).toBeNull();
      expect(isShown("army:2")).toBe(true);
      stop(walking);
      frame();
      expect(key()).not.toBeNull();
    });
  });

  it("takes a finger on a fight's Attack, and lets one anywhere else through to the map", () => {
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(-2, 0, 0), plate: { ...army, relation: "own" } });
    armies.setLabel({ entityId: 3, position: new Vector3(2, 0, 0), plate: army });
    const words = () => column([mapLabelDrawing("frontier").faceOf(army, "token", false)], { width: 60, height: 20 });
    const key = column([], { width: 116, height: 44, element: { tag: "button", press: () => {} } });
    useFoeBlockStore.getState().stand({ ownId: 2, foeId: 3, line: words(), key, tag: words(), ownTag: words() });
    frame();
    const taking = [...page.querySelectorAll<HTMLElement>("*")].filter(({ style }) => style.pointerEvents === "auto");
    useFoeBlockStore.getState().stand(null);
    expect(taking.map(({ localName }) => localName)).toEqual(["button"]);
  });

  it("stands a place's key at its hex while the army it is for is off the screen", () => {
    vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
    const beside = { col: 0, row: 0 };
    const at = getWorldPositionForHex(beside);
    const { x, z } = at;
    layer.createScope("structure").setLabel({ entityId: 1, position: new Vector3(x, 0, z), plate: realm });
    layer.createScope("army").setLabel({
      entityId: 2,
      position: new Vector3(60, 0, 0),
      plate: { ...army, relation: "own" },
    });
    useMapKeyStore.getState().stand({ armyId: 2, beside, piece: keyPiece() });
    frame();
    expect(layer.unitsOnScreen()).toHaveLength(1);
    expect(askedKey()).not.toBeNull();
    useMapKeyStore.getState().stand(null);
  });

  it("stands a place's key at its hex when nothing is drawn on it, and none once the hex leaves the screen", () => {
    vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
    layer.createScope("army").setLabel({
      entityId: 2,
      position: new Vector3(2, 0, 0),
      plate: { ...army, relation: "own" },
    });
    useMapKeyStore.getState().stand({ armyId: 2, beside: { col: 0, row: 0 }, piece: keyPiece() });
    frame();
    expect(askedKey()).not.toBeNull();
    useMapKeyStore.getState().stand({ armyId: 2, beside: { col: 40, row: 0 }, piece: keyPiece() });
    frame();
    expect(askedKey()).toBeNull();
    useMapKeyStore.getState().stand(null);
  });

  it.each([
    [
      "a settlement",
      (position: Vector3) => layer.createScope("structure").setLabel({ entityId: 1, position, plate: realm }),
    ],
    ["an outpost", (position: Vector3) => layer.createScope("structure").setPlaceWithoutLabel(1, position)],
  ])("stands a place's key clear of the whole of %s beside it, not of its label alone", (_, standThere) => {
    vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
    const beside = { col: 0, row: 0 };
    const { x, z } = getWorldPositionForHex(beside);
    layer.createScope("army").setLabel({
      entityId: 2,
      position: new Vector3(60, 0, 0),
      plate: { ...army, relation: "own" },
    });
    useMapKeyStore.getState().stand({ armyId: 2, beside, piece: keyPiece() });
    frame();
    const alone = keyLeft();
    const pixelsAt = (across: number) => ((new Vector3(across, 0, z).project(camera).x + 1) / 2) * 800;
    expect(alone).toBeGreaterThan(pixelsAt(x));
    standThere(new Vector3(x + 3, 2, z));
    frame();
    const right = keyLeft() + 116;
    expect(right).toBeLessThanOrEqual(pixelsAt(x + 3 - 0.8));
    layer.createScope("structure").removeLabel(1);
    const onTheOtherSide = new Vector3(x - 3, 2, z);
    layer.createScope("structure").setLabel({ entityId: 3, position: onTheOtherSide, plate: realm });
    frame();
    expect(keyLeft()).toBe(alone);
  });

  it("stands a place's key under the place, never over its own label, when both its sides are taken", () => {
    vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
    const beside = { col: 0, row: 0 };
    const { x, z } = getWorldPositionForHex(beside);
    const structures = layer.createScope("structure");
    for (const [index, across] of [0, -3, 3].entries())
      structures.setLabel({ entityId: index + 1, position: new Vector3(x + across, 2, z), plate: realm });
    layer.createScope("army").setLabel({
      entityId: 9,
      position: new Vector3(60, 0, 0),
      plate: { ...army, relation: "own" },
    });
    useMapKeyStore.getState().stand({ armyId: 9, beside, piece: keyPiece() });
    frame();
    const foot = ((1 - new Vector3(x, 0, z).project(camera).y) / 2) * 600;
    expect(keyAt("top")).toBeGreaterThan(foot);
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
    layer.placeOrderLine({ at: { x: 40, y: 40 }, size: { width: 80, height: 40 }, foot: 600 });
    const beforeTheDraw = placeOf("army:2");
    camera.position.x -= 4;
    camera.updateMatrixWorld();
    expect(beforeTheDraw).toEqual(before);
  });

  it("places the order line beside its tile clear of a label, and one it cannot clear steps aside until it goes", () => {
    layer.createScope("structure").setLabel({ entityId: 1, position: new Vector3(0, 0, 0), plate: realm });
    frame();
    const { y } = placeOf("structure:1");
    const at = layer.placeOrderLine({ at: { x: 400, y: y - 30 }, size: { width: 80, height: 40 }, foot: 600 });
    frame();
    expect(at).toEqual({ x: 424, y: y - 50 });
    expect(isShown("structure:1")).toBe(true);

    layer.placeOrderLine({ at: { x: 400, y: y - 30 }, size: { width: 1000, height: 700 }, foot: 600 });
    frame();
    expect(isShown("structure:1")).toBe(false);

    layer.placeOrderLine(null);
    frame();
    expect(isShown("structure:1")).toBe(true);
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
