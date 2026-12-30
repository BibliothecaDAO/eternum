import { ASPECT_KNIGHT_SKINS, TroopTier, TroopType } from "@bibliothecadao/types";
import { AnimationClip, type Color, Euler, Mesh, NumberKeyframeTrack, Scene, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import {
  armyGroundSpeedOf,
  ClipTroopArmyLayer,
  resolveClipTroopModel,
  type ClipTroopArmyPresentation,
  type ClipTroopMotion,
} from "./clip-troop-army-layer";
import { ARMOUR_TINT, OWNER_CLOTH_COLOR } from "../../materials/tripo-model-material";
import type { PipelineCompiler } from "../../pipeline-compiler";
import { ARMY_MARCH_PACE, ARMY_MOVEMENT_SPEED, STRIDE_CADENCE } from "../../constants/army-constants";
import { worldYawBetween } from "../../utils/unit-facing";
import { fakeClipTroopTemplate } from "./clip-troop-fixtures";
import { CLIP_TROOP_MODELS, TROOP_ARMOUR_TINTS } from "./clip-troop-models";
import { troopShieldEmblemKey } from "./troop-heraldry";

const army = (entityId: number, motion: ClipTroopMotion = "idle", x = 0): ClipTroopArmyPresentation => ({
  entityId,
  category: TroopType.Knight,
  tier: TroopTier.T1,
  color: "#22aa44",
  motion,
  groundSpeed: 0,
  position: new Vector3(x, 0, 0),
});

async function readyLayer(armies: ClipTroopArmyPresentation[]) {
  const scene = new Scene();
  const loadTemplate = vi.fn(async () => fakeClipTroopTemplate(["idle", "run"]));
  const layer = new ClipTroopArmyLayer(scene, undefined, { loadTemplate });
  layer.sync(armies);
  await Promise.resolve();
  await Promise.resolve();
  layer.sync(armies);
  return { layer, scene, loadTemplate };
}

const drawnClip = (scene: Scene, entityId: number) => scene.getObjectByName(`clip-troop-army:${entityId}`);

describe("which armies play clips", () => {
  it("draws a land troop from its own model at every level, and no army at sea", () => {
    for (const category of Object.values(TroopType)) {
      expect(resolveClipTroopModel(category, false)).toBe(CLIP_TROOP_MODELS[category]);
      expect(resolveClipTroopModel(category, true)).toBeUndefined();
    }
  });
});

describe("what level an army is", () => {
  it("shows on its armour, a colour for each level, and follows the army up", async () => {
    const scene = new Scene();
    const template = fakeClipTroopTemplate(["idle", "run"]);
    const suit = new Mesh();
    suit.name = "suit";
    template.scene.add(suit);
    const layer = new ClipTroopArmyLayer(scene, undefined, { loadTemplate: async () => template });
    const levels = Object.values(TroopTier);
    const standing = levels.map((tier, index) => ({ ...army(index + 1), tier }));
    await layer.prewarmTemplates();
    layer.sync(standing);
    const armour = (entityId: number) => {
      const worn = drawnClip(scene, entityId)!.getObjectByName("suit")!;
      return `#${(worn.userData[ARMOUR_TINT] as Color).getHexString()}`;
    };

    const drawn = standing.map(({ entityId }) => armour(entityId));
    expect(drawn).toEqual(levels.map((tier) => TROOP_ARMOUR_TINTS[tier]));
    expect(new Set(drawn).size).toBe(levels.length);

    layer.sync([{ ...standing[0]!, tier: TroopTier.T3 }, standing[1]!, standing[2]!]);
    expect(armour(1)).toBe(TROOP_ARMOUR_TINTS[TroopTier.T3]);
    layer.dispose();
  });
});

describe("a sample of each troop", () => {
  it("stands where it is shown, casts a shadow as an army does, and is kept unseen once hidden", async () => {
    const scene = new Scene();
    const template = fakeClipTroopTemplate(["idle", "run"]);
    template.scene.add(new Mesh());
    const layer = new ClipTroopArmyLayer(scene, undefined, { loadTemplate: async () => template });
    layer.setShadowsEnabled(true);
    await layer.prewarmTemplates([TroopType.Knight]);

    layer.showSamples(new Vector3(3, 0, 4));
    const [sample] = scene.children;
    expect(scene.children).toHaveLength(1);
    expect(sample!.position.toArray()).toEqual([3, 0, 4]);
    expect(sample!.getObjectByProperty("castShadow", true)).toBeDefined();

    layer.hideSamples();
    expect(scene.children).toEqual([sample]);
    expect(sample!.visible).toBe(false);

    layer.dispose();
    expect(scene.children).toEqual([]);
  });
});

describe("how fast an army crosses the map", () => {
  it("moves a foot troop at its run stride times one cadence, and a horse or any other army at the map's pace", () => {
    for (const category of [TroopType.Knight, TroopType.Archer]) {
      const runStride = CLIP_TROOP_MODELS[category].runStride!;
      expect(armyGroundSpeedOf(category, false)).toBeCloseTo(runStride * STRIDE_CADENCE);
      expect(armyGroundSpeedOf(category, true)).toBe(ARMY_MOVEMENT_SPEED * ARMY_MARCH_PACE);
    }
    expect(armyGroundSpeedOf(TroopType.Paladin, false)).toBe(ARMY_MOVEMENT_SPEED * ARMY_MARCH_PACE);
  });

  it("plays a foot troop's run at its ground speed over its stride, so its feet keep to the ground", async () => {
    const runStride = CLIP_TROOP_MODELS[TroopType.Knight].runStride!;
    const stepping = (name: string) =>
      new AnimationClip(name, 1, [new NumberKeyframeTrack("body.position[x]", [0, 1], [0, 1])]);
    const scene = new Scene();
    const layer = new ClipTroopArmyLayer(scene, undefined, {
      loadTemplate: async () => ({
        ...fakeClipTroopTemplate([]),
        clips: [stepping("idle"), stepping("run")],
      }),
    });
    const moving = (motion: ClipTroopMotion, groundSpeed: number) => [{ ...army(1, motion), groundSpeed }];
    const bodyX = () => drawnClip(scene, 1)!.getObjectByName("body")!.position.x;
    for (let pass = 0; pass < 2; pass += 1) {
      layer.sync(moving("idle", 0));
      await Promise.resolve();
      await Promise.resolve();
    }
    const stepAfterQuarterSecond = (motion: ClipTroopMotion, groundSpeed: number) => {
      layer.sync(moving("idle", 0));
      layer.update(1);
      layer.sync(moving(motion, groundSpeed));
      layer.update(0.25);
      return bodyX();
    };
    expect(stepAfterQuarterSecond("run", runStride * 2)).toBeCloseTo(0.5, 1);
    expect(stepAfterQuarterSecond("run", runStride * 1.5)).toBeCloseTo(0.375, 1);
  });
});

describe("the clip troop army layer", () => {
  it("has no troop to show until its model is decoded, then draws the army where it stands", async () => {
    const scene = new Scene();
    const layer = new ClipTroopArmyLayer(scene, undefined, {
      loadTemplate: async () => fakeClipTroopTemplate(["idle"]),
    });
    layer.sync([army(7, "idle", 3)]);
    expect(layer.hasActor(7)).toBe(false);
    await Promise.resolve();
    await Promise.resolve();
    layer.sync([army(7, "idle", 3)]);
    expect(layer.hasActor(7)).toBe(true);
    expect(drawnClip(scene, 7)!.position.x).toBe(3);
  });

  it.each([true, false])("prepares a troop as it will be drawn, its shadow cast: %s", async (casts) => {
    const template = fakeClipTroopTemplate(["idle"]);
    const body = new Mesh();
    template.scene.add(body);
    const prepared: boolean[] = [];
    const layer = new ClipTroopArmyLayer(new Scene(), async () => void prepared.push(body.castShadow), {
      loadTemplate: async () => template,
    });
    layer.setShadowsEnabled(casts);
    await layer.prewarmTemplates([TroopType.Knight]);
    expect(prepared).toEqual([casts]);
    layer.dispose();
  });

  it("compiles decoded troop templates through compilePipelines during prewarm before actors spawn", async () => {
    const scene = new Scene();
    const compilePipelines = vi.fn<PipelineCompiler>(async () => {});
    const loadTemplate = vi.fn(async () => fakeClipTroopTemplate(["idle", "run"]));
    const layer = new ClipTroopArmyLayer(scene, compilePipelines, { loadTemplate });

    await layer.prewarmTemplates([TroopType.Knight, TroopType.Archer, TroopType.Paladin]);

    expect(loadTemplate).toHaveBeenCalledTimes(3);
    expect(compilePipelines).toHaveBeenCalledTimes(3);
    for (const [, targetScene] of compilePipelines.mock.calls) {
      expect(targetScene).toBe(scene);
    }

    layer.sync([army(9, "idle", 5)]);
    expect(layer.hasActor(9)).toBe(true);
    expect(loadTemplate).toHaveBeenCalledTimes(3);
  });

  it("turns each troop along the map forward yaw across cardinal and diagonal moves", async () => {
    const headings = [
      { id: 1, to: new Vector3(0, 0, 1) },
      { id: 2, to: new Vector3(1, 0, 0) },
      { id: 3, to: new Vector3(0, 0, -1) },
      { id: 4, to: new Vector3(-1, 0, 0) },
      { id: 5, to: new Vector3(Math.sqrt(3) / 2, 0, 0.5) },
    ];
    const presentations = [
      ...headings.map(({ id, to }) => ({
        ...army(id, "run"),
        rotation: new Euler(0, worldYawBetween(new Vector3(0, 0, 0), to), 0),
      })),
      army(6),
    ];
    const { layer, scene } = await readyLayer(presentations);
    layer.sync(presentations);
    for (const { id, to } of headings) {
      expect(drawnClip(scene, id)!.rotation.y).toBeCloseTo(worldYawBetween(new Vector3(0, 0, 0), to));
    }
    expect(drawnClip(scene, 6)!.rotation.y).toBeCloseTo(0);
  });

  it("decodes a troop's model once for all its armies", async () => {
    const { layer, loadTemplate } = await readyLayer([army(1), army(2), army(3)]);
    expect(layer.actorCount).toBe(3);
    expect(loadTemplate).toHaveBeenCalledTimes(1);
  });

  it("makes at most four troops in one pass, and the rest in the next", async () => {
    const armies = [1, 2, 3, 4, 5, 6].map((entityId) => army(entityId));
    const { layer } = await readyLayer(armies);
    expect(layer.actorCount).toBe(4);
    layer.sync(armies);
    expect(layer.actorCount).toBe(6);
  });

  it("plays the clip of what each army is doing, and changes it when the army does", async () => {
    const { layer, scene } = await readyLayer([army(1, "run"), army(2, "idle")]);
    const settle = () => {
      for (let frame = 0; frame < 5; frame += 1) layer.update(0.1);
    };
    const bodyX = (entityId: number) => drawnClip(scene, entityId)!.getObjectByName("body")!.position.x;
    settle();
    expect([bodyX(1), bodyX(2)].map(Math.round)).toEqual([2, 1]);
    layer.sync([army(1, "idle"), army(2, "run")]);
    settle();
    expect([bodyX(1), bodyX(2)].map(Math.round)).toEqual([1, 2]);
  });

  it("draws each army's home order or aspect on its shield, bare when it has none, and dyes its cloth its colour", async () => {
    const painter = { clearRect: () => {}, drawImage: () => {} } as unknown as CanvasRenderingContext2D;
    vi.stubGlobal("document", {
      createElement: () => ({ width: 0, height: 0, getContext: () => painter }),
    });
    try {
      const scene = new Scene();
      const artwork = { width: 64, height: 64 } as unknown as CanvasImageSource;
      const emblems = new Map([
        ["order:4", artwork],
        ["aspect:4", artwork],
      ]);
      const layer = new ClipTroopArmyLayer(scene, undefined, {
        loadTemplate: async () => fakeClipTroopTemplate(["idle"], [], true),
        loadEmblem: async (emblem) => emblems.get(troopShieldEmblemKey(emblem)),
      });
      const armies: ClipTroopArmyPresentation[] = [
        { ...army(1), shieldEmblem: { kind: "order", orderId: 4 } },
        { ...army(2), shieldEmblem: { kind: "aspect", aspect: 4 } },
        { ...army(3), shieldEmblem: { kind: "order", orderId: 99 } },
        army(4),
      ];
      await layer.prewarmTemplates();
      layer.sync(armies);
      const logoShown = (entityId: number) => drawnClip(scene, entityId)!.getObjectByName("shield_logo")!.visible;
      await vi.waitFor(() =>
        expect([logoShown(1), logoShown(2), logoShown(3), logoShown(4)]).toEqual([true, true, false, false]),
      );
      layer.sync([army(1), armies[1], armies[2], armies[3]]);
      expect(logoShown(1)).toBe(false);
      const clothColor = () =>
        drawnClip(scene, 1)!.getObjectByName("shield_logo")!.userData[OWNER_CLOTH_COLOR] as Color;
      expect(clothColor().getHexString()).toBe("22aa44");
      layer.sync([{ ...army(1), color: "#aa2222" }]);
      expect(clothColor().getHexString()).toBe("aa2222");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("hands its fight a fighter over the army's troop: its attack clips and their blow moments, its hit, its fall", async () => {
    const scene = new Scene();
    const layer = new ClipTroopArmyLayer(scene, undefined, {
      loadTemplate: async () => fakeClipTroopTemplate(["idle", "run", "attack", "hit", "death"]),
    });
    for (let pass = 0; pass < 2; pass += 1) {
      layer.sync([army(1)]);
      await Promise.resolve();
      await Promise.resolve();
    }
    const fighter = layer.fighter(1, new Vector3(4, 0, 0), false)!;
    expect(fighter.timing()).toMatchObject({ reach: "melee", hitSeconds: 1 });
    expect(fighter.timing().strikes).toEqual([{ clip: "attack", blowAt: expect.closeTo(0.15, 2), seconds: 1 }]);
    const bodyX = () => Math.round(drawnClip(scene, 1)!.getObjectByName("body")!.position.x);
    fighter.strike("attack", 1);
    layer.update(0.3);
    expect(bodyX()).toBe(3);
    fighter.flinch(1);
    layer.update(0.3);
    expect(bodyX()).toBe(4);
    expect(layer.fighter(9, new Vector3(), false)).toBeUndefined();
  });

  it("walks an army up to its foe on its walk clip, holds its place there whatever it is ordered, and walks it home", async () => {
    const scene = new Scene();
    const clips = ["idle", "run", "walk", "attack", "hit"];
    const model = { walksUp: { clip: "walk", unitsPerSecond: 2, stopsBefore: 0.88 } };
    const layer = new ClipTroopArmyLayer(scene, undefined, {
      loadTemplate: async () => {
        const template = fakeClipTroopTemplate(clips);
        return { ...template, model: { ...template.model, ...model } };
      },
    });
    const show = (motion: ClipTroopMotion) => layer.sync([army(1, motion), army(2, "idle", 4)]);
    for (let pass = 0; pass < 2; pass += 1) {
      show("idle");
      await Promise.resolve();
      await Promise.resolve();
    }
    const pass = (seconds: number, motion: ClipTroopMotion = "idle") => {
      for (let frame = 0; frame < Math.round(seconds * 20); frame += 1) {
        show(motion);
        layer.update(0.05);
      }
    };
    expect(layer.stepsFromRest().size).toBe(0);

    layer.sync([army(1, "idle", -2), army(2, "idle", 4)]);
    const fighter = layer.fighter(1, new Vector3(4, 0, 0), false)!;
    expect(fighter.timing().walksUp!.way).toBeCloseTo(5.12);
    show("idle");
    const walk = fighter.timing().walksUp!;
    const bodyX = () => Math.round(drawnClip(scene, 1)!.getObjectByName("body")!.position.x);
    expect(walk).toMatchObject({ clip: "walk", way: expect.closeTo(3.12), seconds: expect.closeTo(0.8) });
    fighter.faces();
    fighter.walkUp(walk);
    pass(0.5);
    expect(layer.stepsFromRest().get(1)!.x).toBeGreaterThan(0.5);
    pass(0.6);
    expect(layer.stepsFromRest().get(1)!.x).toBeCloseTo(3.12);
    expect(layer.armiesHeldByFights()).toEqual(new Set([1]));
    pass(0.3, "run");
    expect(layer.stepsFromRest().get(1)!.x).toBeCloseTo(3.12);

    fighter.walkUp(walk);
    pass(0.9);
    fighter.strike("attack", 1);
    pass(0.4);
    expect(bodyX()).toBe(clips.indexOf("attack") + 1);

    fighter.walkHome(walk);
    expect(layer.armiesHeldByFights().size).toBe(0);
    pass(1.2);
    expect(layer.stepsFromRest().size).toBe(0);
  });

  it("lets an army ordered away leave from its foe's side, without the walk home", async () => {
    const layer = new ClipTroopArmyLayer(new Scene(), undefined, {
      loadTemplate: async () => fakeClipTroopTemplate(["idle", "run", "walk"]),
    });
    for (let pass = 0; pass < 2; pass += 1) {
      layer.sync([army(1)]);
      await Promise.resolve();
      await Promise.resolve();
    }
    const walk = { clip: "walk", rate: 1, way: 1, seconds: 0.5 };
    const fighter = layer.fighter(1, new Vector3(4, 0, 0), false)!;
    fighter.faces();
    fighter.walkUp(walk);
    for (let frame = 0; frame < 20; frame += 1) layer.update(0.05);
    fighter.walkHome(walk);
    layer.sync([army(1, "run")]);
    for (let frame = 0; frame < 6; frame += 1) layer.update(0.05);
    expect(layer.stepsFromRest().size).toBe(0);
  });

  it("faces both attacker and defender toward each other in battle, holds battle facing while idle, and resumes walking heading on the next move", async () => {
    const scene = new Scene();
    const layer = new ClipTroopArmyLayer(scene, undefined, {
      loadTemplate: async () => fakeClipTroopTemplate(["idle", "run", "attack", "hit"]),
    });
    const westOrigin = new Vector3(0, 0, 0);
    const eastTarget = new Vector3(4, 0, 0);
    const marchYaw = worldYawBetween(westOrigin, new Vector3(1, 0, 2));
    const defenderStartYaw = worldYawBetween(eastTarget, new Vector3(4, 0, -3));
    const armies = [
      { ...army(1), rotation: new Euler(0, marchYaw, 0) },
      { ...army(2, "idle", 4), rotation: new Euler(0, defenderStartYaw, 0) },
    ];
    for (let pass = 0; pass < 2; pass += 1) {
      layer.sync(armies);
      await Promise.resolve();
      await Promise.resolve();
    }
    const bodyX = (entityId: number) => Math.round(drawnClip(scene, entityId)!.getObjectByName("body")!.position.x);
    expect(drawnClip(scene, 1)!.rotation.y).toBeCloseTo(marchYaw);
    expect(drawnClip(scene, 2)!.rotation.y).toBeCloseTo(defenderStartYaw);

    const [attacker, defender] = [layer.fighter(1, eastTarget, false)!, layer.fighter(2, westOrigin, false)!];
    attacker.faces();
    defender.faces();
    attacker.strike("attack", 1);
    defender.flinch(1);
    layer.sync(armies);
    for (let frame = 0; frame < 5; frame += 1) layer.update(0.1);
    const attackerBattleYaw = worldYawBetween(westOrigin, eastTarget);
    const defenderBattleYaw = worldYawBetween(eastTarget, westOrigin);
    expect([bodyX(1), bodyX(2)]).toEqual([3, 4]);
    expect(drawnClip(scene, 1)!.rotation.y).toBeCloseTo(attackerBattleYaw);
    expect(drawnClip(scene, 2)!.rotation.y).toBeCloseTo(defenderBattleYaw);

    for (let frame = 0; frame < 12; frame += 1) layer.update(0.1);
    layer.sync(armies);
    expect([bodyX(1), bodyX(2)]).toEqual([1, 1]);
    expect(drawnClip(scene, 1)!.rotation.y).toBeCloseTo(attackerBattleYaw);
    expect(drawnClip(scene, 2)!.rotation.y).toBeCloseTo(defenderBattleYaw);

    attacker.fightOver!();
    defender.fightOver!();
    const nextWalkYaw = worldYawBetween(westOrigin, new Vector3(-2, 0, -3));
    const walking = [{ ...army(1, "run"), rotation: new Euler(0, nextWalkYaw, 0) }, armies[1]];
    layer.sync(walking);
    expect(drawnClip(scene, 1)!.rotation.y).toBeCloseTo(nextWalkYaw);
    expect(drawnClip(scene, 2)!.rotation.y).toBeCloseTo(defenderBattleYaw);

    layer.sync([{ ...army(1, "idle"), rotation: new Euler(0, nextWalkYaw, 0) }, armies[1]]);
    expect(drawnClip(scene, 1)!.rotation.y).toBeCloseTo(nextWalkYaw);

    layer.fighter(1, westOrigin, false);
    expect(drawnClip(scene, 1)!.rotation.y).toBeCloseTo(nextWalkYaw);
  });

  it("says which army its fight will fell, from the fight's start to its fall or to a fight broken off", async () => {
    const layer = new ClipTroopArmyLayer(new Scene(), undefined, {
      loadTemplate: async () => fakeClipTroopTemplate(["idle", "attack", "hit", "death"]),
    });
    for (let pass = 0; pass < 2; pass += 1) {
      layer.sync([army(1), army(2, "idle", 4)]);
      await Promise.resolve();
      await Promise.resolve();
    }
    const falling = () => [1, 2].filter((entityId) => layer.fallsInItsFight(entityId));
    expect(falling()).toEqual([]);
    const felled = layer.fighter(1, new Vector3(4, 0, 0), true)!;
    const brokenOff = layer.fighter(2, new Vector3(), true)!;
    expect(falling()).toEqual([1, 2]);
    felled.fall({ rate: 1, from: 0 });
    expect(falling()).toEqual([2]);
    brokenOff.fightOver!();
    expect(falling()).toEqual([]);
  });

  it("holds a troop its fight felled before the game removed it, lying, and lays it to rest once removed", async () => {
    const scene = new Scene();
    const layer = new ClipTroopArmyLayer(scene, undefined, {
      loadTemplate: async () => fakeClipTroopTemplate(["idle", "death"]),
    });
    for (let pass = 0; pass < 2; pass += 1) {
      layer.sync([army(1)]);
      await Promise.resolve();
      await Promise.resolve();
    }
    layer.fighter(1, new Vector3(4, 0, 0), true)!.fall({ rate: 1, from: 0 });
    layer.sync([army(1)]);
    layer.update(0.5);
    expect(Math.round(drawnClip(scene, 1)!.getObjectByName("body")!.position.x)).toBe(2);
    layer.sync([]);
    layer.update(0.1);
    expect(Math.round(drawnClip(scene, 1)!.getObjectByName("body")!.position.x)).toBe(2);
    for (let frame = 0; frame < 30; frame += 1) layer.update(0.1);
    expect(drawnClip(scene, 1)).toBeUndefined();
  });

  it("lets a destroyed army's troop die where it stood, then takes it away", async () => {
    const scene = new Scene();
    const layer = new ClipTroopArmyLayer(scene, undefined, {
      loadTemplate: async () => fakeClipTroopTemplate(["idle", "death"]),
    });
    for (let pass = 0; pass < 2; pass += 1) {
      layer.sync([army(1, "idle", 3)]);
      await Promise.resolve();
      await Promise.resolve();
    }
    layer.fall(1);
    layer.sync([]);
    expect(layer.hasActor(1)).toBe(false);
    for (let frame = 0; frame < 5; frame += 1) layer.update(0.1);
    expect(Math.round(drawnClip(scene, 1)!.getObjectByName("body")!.position.x)).toBe(2);
    expect(drawnClip(scene, 1)!.position.x).toBe(3);
    for (let frame = 0; frame < 30; frame += 1) layer.update(0.1);
    expect(drawnClip(scene, 1)).toBeUndefined();
  });

  it("removes the troop of an army that is no longer shown", async () => {
    const { layer, scene } = await readyLayer([army(1), army(2)]);
    layer.sync([army(2)]);
    expect(layer.hasActor(1)).toBe(false);
    expect(drawnClip(scene, 1)).toBeUndefined();
    expect(drawnClip(scene, 2)).toBeDefined();
  });

  it("leaves the army to its fallback model when its troop model fails to load", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const loadTemplate = vi.fn(async () => {
      throw new Error("404");
    });
    const layer = new ClipTroopArmyLayer(new Scene(), undefined, { loadTemplate });
    for (let pass = 0; pass < 3; pass += 1) {
      layer.sync([army(1)]);
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(layer.hasActor(1)).toBe(false);
    expect(loadTemplate).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });

  it("releases its troops and their models when disposed", async () => {
    const { layer, scene } = await readyLayer([army(1)]);
    layer.dispose();
    expect(layer.actorCount).toBe(0);
    expect(drawnClip(scene, 1)).toBeUndefined();
  });
});

describe("a set cleared for a retake", () => {
  it("takes every fallen figure off at once, so the army stands again, fresh, on its next sync", async () => {
    const { layer, scene } = await readyLayer([army(1)]);
    const first = drawnClip(scene, 1);
    layer.fighter(1, new Vector3(1, 0, 0), true)!.fall({ rate: 1, from: 0 });
    layer.sync([army(1)]);
    expect(drawnClip(scene, 1)).toBe(first);

    layer.clearFallen();
    expect(drawnClip(scene, 1)).toBeUndefined();
    layer.sync([army(1)]);
    expect(drawnClip(scene, 1)).toBeDefined();
    expect(drawnClip(scene, 1)).not.toBe(first);
  });
});

describe("an army in its skin", () => {
  const skin = ASPECT_KNIGHT_SKINS[1];

  function layerWith(dressTemplate: () => Promise<ReturnType<typeof fakeClipTroopTemplate>>) {
    const scene = new Scene();
    const dress = vi.fn(dressTemplate);
    const loadTemplate = vi.fn(async () => fakeClipTroopTemplate(["idle", "run", "attack"]));
    return {
      scene,
      dress,
      loadTemplate,
      layer: new ClipTroopArmyLayer(scene, undefined, { loadTemplate, dressTemplate: dress }),
    };
  }
  const dressed = async () => ({ ...fakeClipTroopTemplate(["idle", "run", "attack"]), paint: skin.paint });

  it("stands as the plain troop until its paint is in, then wears it, with one actor drawn all along", async () => {
    const { scene, layer, dress, loadTemplate } = layerWith(dressed);
    await layer.prewarmTemplates();
    const armies = [{ ...army(1), skin }, { ...army(2), skin }, army(3)];
    layer.sync(armies);
    expect(layer.drawnPaints()).toEqual({ 1: null, 2: null, 3: null });
    await vi.waitFor(() => {
      layer.sync(armies);
      expect(layer.drawnPaints()).toEqual({ 1: skin.paint, 2: skin.paint, 3: null });
    });
    expect(scene.children.filter(({ name }) => name.startsWith("clip-troop-army:"))).toHaveLength(3);
    expect(dress).toHaveBeenCalledTimes(1);
    expect(loadTemplate).toHaveBeenCalledTimes(Object.values(TroopType).length);
    layer.dispose();
  });

  it("is prepared in the scene that draws it, lights and all", async () => {
    const land = new Scene();
    const parade = new Scene();
    land.add(parade);
    const compilePipelines = vi.fn<PipelineCompiler>(async () => {});
    const loadTemplate = async () => fakeClipTroopTemplate(["idle"]);
    const layer = new ClipTroopArmyLayer(parade, compilePipelines, { loadTemplate, dressTemplate: dressed });
    await layer.prewarmTemplates([TroopType.Knight]);
    layer.sync([{ ...army(1), skin }]);
    await vi.waitFor(() => expect(compilePipelines).toHaveBeenCalledTimes(2));
    expect(compilePipelines.mock.calls.map(([, scene]) => scene === land)).toEqual([true, true]);
    layer.dispose();
  });

  it("keeps its clothes through a fight and changes them on its next march", async () => {
    const { layer } = layerWith(dressed);
    await layer.prewarmTemplates();
    layer.sync([army(1)]);
    const fighter = layer.fighter(1, new Vector3(1, 0, 0), false)!;
    await vi.waitFor(() => {
      layer.sync([
        { ...army(1), skin },
        { ...army(2), skin },
      ]);
      expect(layer.drawnPaints()).toEqual({ 1: null, 2: skin.paint });
    });
    fighter.fightOver!();
    layer.sync([{ ...army(1, "run"), skin }]);
    layer.sync([{ ...army(1, "run"), skin }]);
    expect(layer.drawnPaints()).toEqual({ 1: skin.paint });
    layer.dispose();
  });

  it("stays the plain troop when its paint cannot be loaded", async () => {
    const reported = vi.spyOn(console, "error").mockImplementation(() => {});
    const { layer } = layerWith(() => Promise.reject(new Error("no paint")));
    await layer.prewarmTemplates();
    layer.sync([{ ...army(1), skin }]);
    await vi.waitFor(() => expect(reported).toHaveBeenCalledOnce());
    layer.sync([{ ...army(1), skin }]);
    expect(layer.drawnPaints()).toEqual({ 1: null });
    reported.mockRestore();
    layer.dispose();
  });
});
