import { formatPercent } from "@bibliothecadao/types";
import { PerspectiveCamera, Vector3 } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { chooseLanguage } from "@/language";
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
import { useFoeBlockStore } from "./foe-block";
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
  const scaleOf = (key: string) => Number(/scale\(([\d.]+)\)/.exec(movedPart(key).style.transform)![1]);
  const sizeOf = (key: string) => {
    const { width, height } = faceIn(label(key)).style;
    const scale = scaleOf(key) * gameLayers.scale;
    return { width: parseFloat(width) * scale, height: parseFloat(height) * scale };
  };
  const boxOf = (key: string): Box => ({ ...placeOf(key), ...sizeOf(key) });
  const numberOf = (key: string) => {
    const number = label(key).querySelector<HTMLElement>("[data-count]")!;
    const at = placeOf(key);
    const scale = scaleOf(key) * gameLayers.scale;
    for (let each = number; each !== movedPart(key); each = each.parentElement!) {
      at.x += scale * parseFloat(each.style.left || "0");
      at.y += scale * parseFloat(each.style.top || "0");
    }
    return {
      x: at.x + (scale * parseFloat(number.style.width)) / 2,
      y: at.y + (scale * parseFloat(number.style.height)) / 2,
    };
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
    layer = new MapPlateLayer(mapLabelDrawing("blitz"));
  });

  afterEach(() => {
    layer.dispose();
    leave();
    page.remove();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("skips relayout for the same targets in another order and sees a changed member", () => {
    vi.spyOn(performance, "now").mockReturnValue(100);
    layer.setAttackTargets(new Set([2, 3]));
    frame();
    const copied = vi.spyOn(layer["drawn"].projectionMatrix, "copy");
    layer.setAttackTargets(new Set([3, 2]));
    frame();
    expect(copied).not.toHaveBeenCalled();
    layer.setAttackTargets(new Set([3, 4]));
    frame();
    expect(copied).toHaveBeenCalledOnce();
  });

  it("relabels stationary troops when the player switches languages", async () => {
    layer.dispose();
    layer = new MapPlateLayer(mapLabelDrawing("frontier"));
    layer.createScope("army").setLabel({ entityId: 2, position: new Vector3(1, 1, 0), plate: army });
    frame();
    expect(label("army:2").textContent).toContain("1,321");
    try {
      await chooseLanguage("de");
      frame();
      expect(label("army:2").textContent).toContain("1.321");
      expect(faceIn(label("army:2")).getAttribute("aria-label")).toContain(
        words.staminaWithReading(formatPercent(0.5)),
      );
    } finally {
      await chooseLanguage("en");
      localStorage.removeItem("eternum-language");
    }
  });

  it("shows troops at rest and opens their details on hover in Frontier", () => {
    layer.dispose();
    layer = new MapPlateLayer(mapLabelDrawing("frontier"));
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(1, 1, 0), plate: army });
    layer.createScope("structure").setLabel({ entityId: 1, position: new Vector3(-2, 1, 0), plate: realm });
    frame();
    expect(layer.platesOnScreen()).toHaveLength(2);
    expect(layer.unitsOnScreen()).toHaveLength(2);
    expect(faceIn(label("army:2")).getAttribute("aria-label")).toContain("1,321");
    expect(label("army:2").textContent).toContain("1,321");
    expect(label("structure:1").textContent).toContain("900");
    armies.setHover(2);
    frame();
    expect(label("army:2").textContent).toContain(army.homeName);
    armies.clearHover();
    frame();
    expect(viewOf("army:2")).toBe("token");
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
      layer.dispose();
      layer = new MapPlateLayer(mapLabelDrawing("frontier"));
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
        const tag = label("army:2");
        expect(tag.querySelector("[data-count]")?.textContent).toBe("1,321");
        const stamina = tag.querySelector('[role="meter"]');
        expect(stamina?.getAttribute("aria-valuenow")).toBe("60");
        expect(stamina?.getAttribute("aria-valuemax")).toBe("120");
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

  it("keeps resting armies in the same form and keeps their accessible names while panning", () => {
    layer.dispose();
    layer = new MapPlateLayer(mapLabelDrawing("frontier"));
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(-2, 0, 0), plate: { ...untiered, relation: "own" } });
    armies.setLabel({ entityId: 3, position: new Vector3(2, 0, 0), plate: { ...untiered, owner: "Maelis" } });
    for (const zoom of [2, 0.5]) {
      const seen = seenFrom(zoom);
      for (const x of [-2, 0, 2]) {
        seen.position.x = x;
        seen.updateMatrixWorld();
        frame(seen);
        for (const id of [2, 3]) {
          const face = faceIn(label(`army:${id}`));
          const owner = id === 2 ? untiered.owner : "Maelis";
          expect(face.textContent).toBe("1,321");
          expect(face.getAttribute("aria-label")).toContain(owner);
          expect(Boolean(face.querySelector("[data-combat-mark]"))).toBe(zoom === 2);
        }
      }
    }
  });

  it("keeps Frontier counts visible through selection, forecast and dismissal", () => {
    layer.dispose();
    layer = new MapPlateLayer(mapLabelDrawing("frontier"));
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(-2, 0, 0), plate: { ...untiered, relation: "own" } });
    armies.setLabel({ entityId: 3, position: new Vector3(2, 0, 0), plate: untiered });
    armies.setLabel({ entityId: 4, position: new Vector3(4, 0, 0), plate: untiered });
    const counts = () => [2, 3, 4].map((id) => label(`army:${id}`).querySelector("[data-count]")?.textContent);
    layer.setSelected(2);
    layer.setAttackTargets(new Set([3]));
    frame();
    expect(counts()).toEqual(["1,321", "1,321", "1,321"]);
    const [unit] = nonEmpty(layer.unitsOnScreen());
    const marker = boxOf("army:2");
    expect(Math.abs(unit.y + unit.height - marker.y - marker.height)).toBeLessThanOrEqual(0.5);
    useFoeBlockStore.getState().stand({ ownId: 2, foeId: 3 });
    layer.setAttackTargets(new Set());
    layer.setSelected(null);
    frame();
    expect(counts()).toEqual(["1,321", "1,321", "1,321"]);
    useFoeBlockStore.getState().stand(null);
    frame();
    expect(counts()).toEqual(["1,321", "1,321", "1,321"]);
  });

  it("keeps both counts on their tiles while the forecast is open", () => {
    const armies = layer.createScope("army");
    armies.setLabel({ entityId: 2, position: new Vector3(-2, 0, 0), plate: { ...untiered, relation: "own" } });
    armies.setLabel({ entityId: 3, position: new Vector3(2, 0, 0), plate: untiered });
    frame();
    const counts = () => [boxOf("army:2"), boxOf("army:3")];
    const before = counts();
    useFoeBlockStore.getState().stand({ ownId: 2, foeId: 3 });
    frame();
    expect(counts()).toEqual(before);
    useFoeBlockStore.getState().stand(null);
  });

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
