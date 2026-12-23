import { BiomeType } from "@bibliothecadao/types";
import { Euler, type InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { RELIC_KINDS } from "@/ui/design-system/domain-icon-meaning";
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

  it("goes when the last relic runs out", () => {
    const { model, glows } = armyOnTheMap();
    model.setEntityRelics(ARMY, ["StaminaRegen"]);

    model.setEntityRelics(ARMY, []);

    for (const glow of nonEmpty(glows)) {
      expect(placeOf(glow, SLOT).scale).toBe(0);
      expect(shownKinds(glow, SLOT)).toEqual([]);
    }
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
});
