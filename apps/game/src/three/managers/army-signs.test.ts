import { BiomeType } from "@bibliothecadao/types";
import { Euler, type InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { RELIC_KINDS } from "@/ui/design-system/domain-icon-meaning";
import { BANE_HEX, HUD_SHEET, RELIC_HEX } from "@/tokens";
import { nonEmpty } from "@/testing/non-empty";
import { ArmyModel } from "./army-model";
import { ARMY_BANE_DIAMETER } from "./bane-ring";

vi.mock("@/ui/config", async (importOriginal) => ({ ...(await importOriginal<object>()), FELT_CENTER: () => 0 }));

const ARMY = 7;
const SLOT = 3;

const armyOnTheMap = () => {
  const scene = new Scene();
  const model = new ArmyModel(scene, () => BiomeType.Grassland);
  const glows = ["army-relic-sigil", "army-relic-motes"].map((name) => scene.getObjectByName(name) as InstancedMesh);
  const bane = scene.getObjectByName("army-bane-ring") as InstancedMesh;
  model.updateInstance(ARMY, SLOT, new Vector3(4, 0.5, -2), new Vector3(1, 1, 1), new Euler());
  return { model, glows, bane };
};

const placeOf = (mesh: InstancedMesh, slot: number) => {
  const matrix = new Matrix4();
  mesh.getMatrixAt(slot, matrix);
  return { at: new Vector3().setFromMatrixPosition(matrix), scale: new Vector3().setFromMatrixScale(matrix).x };
};

const shownKinds = (mesh: InstancedMesh, slot: number) => {
  const mask = mesh.geometry.getAttribute("aRelics").getX(slot);
  return RELIC_KINDS.filter((_, index) => (mask >> index) & 1);
};

describe("an army's running relics", () => {
  it("shows nothing under an army with no relic running", () => {
    const { glows } = armyOnTheMap();

    for (const glow of nonEmpty(glows)) expect(placeOf(glow, SLOT).scale).toBe(0);
  });

  it("rings and sparks the army in each running relic's kind, both under it", () => {
    const { model, glows } = armyOnTheMap();

    model.setEntityRelics(ARMY, ["Blade", "Ward"]);

    for (const glow of nonEmpty(glows)) {
      const { at, scale } = placeOf(glow, SLOT);
      expect([at.x, at.y, at.z]).toEqual([4, 0.5, -2]);
      expect(scale).toBe(1);
      expect(shownKinds(glow, SLOT)).toEqual(["Blade", "Ward"]);
    }
  });

  it("shows all five kinds when all five run on one army", () => {
    const { model, glows } = armyOnTheMap();

    model.setEntityRelics(ARMY, [...RELIC_KINDS].reverse());

    for (const glow of nonEmpty(glows)) expect(shownKinds(glow, SLOT)).toEqual(RELIC_KINDS);
  });

  it("goes when the last relic runs out", () => {
    const { model, glows } = armyOnTheMap();
    model.setEntityRelics(ARMY, ["StaminaRegen"]);

    model.setEntityRelics(ARMY, []);

    for (const glow of nonEmpty(glows)) {
      expect(placeOf(glow, SLOT).scale).toBe(0);
      expect(shownKinds(glow, SLOT)).toEqual([]);
    }
  });

  it("follows the army as it moves", () => {
    const { model, glows } = armyOnTheMap();
    model.setEntityRelics(ARMY, ["StaminaRegen"]);

    model.updateInstance(ARMY, SLOT, new Vector3(6, 0.5, 1), new Vector3(1, 1, 1), new Euler());

    for (const glow of nonEmpty(glows)) expect(placeOf(glow, SLOT).at.toArray()).toEqual([6, 0.5, 1]);
  });
});

describe("a baned army's ring", () => {
  it("rings a baned army under its relics, wider than them, and goes when the bane breaks", () => {
    const { model, glows, bane } = armyOnTheMap();
    expect(placeOf(bane, SLOT).scale).toBe(0);

    model.setEntityRelics(ARMY, ["Ward"]);
    model.setEntityBaned(ARMY, true);

    expect(placeOf(bane, SLOT).at.toArray()).toEqual([4, 0.5, -2]);
    expect(placeOf(bane, SLOT).scale).toBeCloseTo(ARMY_BANE_DIAMETER);
    for (const glow of nonEmpty(glows)) expect(shownKinds(glow, SLOT)).toEqual(["Ward"]);

    model.setEntityBaned(ARMY, false);

    expect(placeOf(bane, SLOT).scale).toBe(0);
    for (const glow of nonEmpty(glows)) expect(placeOf(glow, SLOT).scale).toBe(1);
  });

  it("follows a baned army with no relic as it moves", () => {
    const { model, bane } = armyOnTheMap();
    model.setEntityBaned(ARMY, true);

    model.updateInstance(ARMY, SLOT, new Vector3(6, 0.5, 1), new Vector3(1, 1, 1), new Euler());

    expect(placeOf(bane, SLOT).at.toArray()).toEqual([6, 0.5, 1]);
  });
});

const oklab = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const [l, m, s] = [
    0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
    0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
    0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
  ].map(Math.cbrt);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const apart = (one: string, other: string) => Math.hypot(...oklab(one).map((value, at) => value - oklab(other)[at]!));

describe("a relic's colour", () => {
  const relics = Object.values(RELIC_HEX);
  const marks = [HUD_SHEET.own, HUD_SHEET.ally, HUD_SHEET.enemy, HUD_SHEET.neutral, BANE_HEX];

  it("stands clear of every other kind", () => {
    for (const one of nonEmpty(relics))
      for (const other of nonEmpty(relics)) if (one !== other) expect(apart(one, other)).toBeGreaterThan(0.15);
  });

  it("stands clear of the sides' marks and the bane", () => {
    for (const relic of nonEmpty(relics))
      for (const mark of nonEmpty(marks)) expect(apart(relic, mark)).toBeGreaterThan(0.065);
  });
});
