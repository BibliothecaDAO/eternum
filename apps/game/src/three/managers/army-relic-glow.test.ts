import { BiomeType } from "@bibliothecadao/types";
import { Euler, type InstancedMesh, Matrix4, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";

import { RELIC_KINDS, RELIC_TONES } from "@/ui/design-system/domain-icon-meaning";
import { HUD_SHEET } from "@/tokens";
import { ArmyModel } from "./army-model";

vi.mock("@/ui/config", async (importOriginal) => ({ ...(await importOriginal<object>()), FELT_CENTER: () => 0 }));

const ARMY = 7;
const SLOT = 3;

const armyOnTheMap = () => {
  const scene = new Scene();
  const model = new ArmyModel(scene, () => BiomeType.Grassland);
  const glows = ["army-relic-sigil", "army-relic-motes"].map((name) => scene.getObjectByName(name) as InstancedMesh);
  model.updateInstance(ARMY, SLOT, new Vector3(4, 0.5, -2), new Vector3(1, 1, 1), new Euler());
  return { model, glows };
};

const placeOf = (mesh: InstancedMesh, slot: number) => {
  const matrix = new Matrix4();
  mesh.getMatrixAt(slot, matrix);
  return { at: new Vector3().setFromMatrixPosition(matrix), scale: new Vector3().setFromMatrixScale(matrix).x };
};

const shownKinds = (mesh: InstancedMesh, slot: number) => {
  const relics = mesh.geometry.getAttribute("aRelics");
  return [relics.getX(slot), relics.getY(slot), relics.getZ(slot), relics.getW(slot)]
    .filter((code) => code > 0)
    .map((code) => RELIC_KINDS[code - 1]);
};

describe("an army's running relics", () => {
  it("shows nothing under an army with no relic running", () => {
    const { glows } = armyOnTheMap();

    for (const glow of glows) expect(placeOf(glow, SLOT).scale).toBe(0);
  });

  it("rings and sparks the army in each running relic's kind, both under it", () => {
    const { model, glows } = armyOnTheMap();

    model.setEntityRelics(ARMY, ["Blade", "Ward"]);

    for (const glow of glows) {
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

    for (const glow of glows) {
      expect(placeOf(glow, SLOT).scale).toBe(0);
      expect(shownKinds(glow, SLOT)).toEqual([]);
    }
  });

  it("follows the army as it moves", () => {
    const { model, glows } = armyOnTheMap();
    model.setEntityRelics(ARMY, ["Plunder"]);

    model.updateInstance(ARMY, SLOT, new Vector3(6, 0.5, 1), new Vector3(1, 1, 1), new Euler());

    for (const glow of glows) expect(placeOf(glow, SLOT).at.toArray()).toEqual([6, 0.5, 1]);
  });
});

describe("a relic's colour", () => {
  it("is its painting's chip colour, one apart from every other kind", () => {
    expect(RELIC_TONES.Plunder).toBe(HUD_SHEET["relic-exploration"]);
    expect(new Set(RELIC_KINDS.map((kind) => RELIC_TONES[kind])).size).toBe(RELIC_KINDS.length);
  });
});
