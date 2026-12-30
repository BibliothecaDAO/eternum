import { readFileSync, readdirSync } from "node:fs";

import { beastMeaning } from "@/ui/design-system/domain-icon-meaning";
import { iconDefinition } from "@/ui/design-system/icon-meaning";
import { describe, expect, it } from "vitest";
import {
  BEASTS,
  BEAST_ROWS,
  DEEP_SHADOW,
  STRAGGLERS,
  sharedWords,
  StructureType,
  TroopType,
  VEIL_BOSSES,
  beastModel,
  beastOfPetKind,
  beastsOfFamily,
  petKindOf,
  RESOURCE_PRECISION_BIGINT,
} from "@bibliothecadao/types";
import { MODE_MODEL_PATHS } from "../constants/mode-model-paths";
import { Mesh, Vector3 } from "three";
import { resolveProceduralModel } from "./procedural-model-resolver";
import { resolveStructureRotationY } from "./structure-orientation";
import { FRONTIER_BEASTS, frontierBeast, frontierSiteComposition } from "./frontier-beast";
import { RING_GUARDS } from "@/testing/frontier/site-guards";
import {
  beastScale,
  HOLLOW_DEPTH,
  LARGEST_BEAST_SCALE,
  readFrontierBeast,
  readStandingFrontierBeast,
  siteReward,
  VEIL_DEPTH,
} from "@bibliothecadao/eternum";

const scaled = (count: number) => BigInt(count) * RESOURCE_PRECISION_BIGINT;
const facts = (
  category: StructureType,
  depth = 0,
  guard: TroopType = TroopType.Knight,
  { troops = 1_000, remaining = 1, cleared = false, spacing = 10, stepsOut = 0 } = {},
) => {
  const rows = {
    SliceRules: { day_unit_seconds: 86400 },
    GameRegistry: { start_main_at: 0, seed: 1 },
    SettlementRules: { spacing },
    Structure: { game_id: 1, entity_id: 9, base: { category } },
    ExpeditionSite: {
      game_id: 1,
      entity_id: 9,
      category,
      initial_guard_count: scaled(troops),
      col: spacing / 2 + stepsOut,
      row: depth * spacing + spacing / 2,
      clear: cleared ? { explorer_id: 1n, home_id: 7n, reward: null } : null,
    },
    Guard: { troops: { category: guard, tier: "T1", count: scaled(remaining) } },
  };
  const read = (model: keyof typeof rows) => rows[model];
  return { get: read, require: read } as never;
};
const without = (store: ReturnType<typeof facts>, missing: string) => {
  const original = store as { get: (model: string) => unknown };
  return { get: (model: string) => (model === missing ? undefined : original.get(model)) } as never;
};

describe("Frontier guard identity", () => {
  it("keeps the procedural rift inside all six terrain edges at its live composition", () => {
    const paths = MODE_MODEL_PATHS.frontier.structureModelPaths[StructureType.Rift];
    const kit = resolveProceduralModel(paths[0]);
    expect(kit).not.toBeNull();
    const composition = frontierSiteComposition(StructureType.Rift);
    const point = new Vector3();
    const points: Array<[number, number]> = [];
    kit!.scene.updateMatrixWorld(true);
    kit!.scene.traverse((part) => {
      if (!(part instanceof Mesh)) return;
      const positions = part.geometry.getAttribute("position");
      for (let index = 0; index < positions.count; index++) {
        point.fromBufferAttribute(positions, index).applyMatrix4(part.matrixWorld);
        points.push([point.x * composition.baseScale, point.z * composition.baseScale + composition.baseZ]);
      }
      part.geometry.dispose();
    });
    for (let direction = 0; direction < 6; direction++) {
      expect(resolveStructureRotationY([paths[0], FRONTIER_BEASTS["dark-fey"].path], (direction * Math.PI) / 3)).toBe(
        0,
      );
      const angle = (direction * Math.PI) / 3;
      const edge = Math.max(...points.map(([x, z]) => x * Math.cos(angle) + z * Math.sin(angle)));
      expect(edge).toBeLessThanOrEqual(Math.sqrt(3) / 2);
    }
  });

  it("ships exactly the models the beast tables stand on, the Deep's beasts and the Basilisk included", () => {
    const species = [...new Set(BEAST_ROWS.map(beastModel))].sort();
    expect(Object.keys(FRONTIER_BEASTS).sort()).toEqual(species);
    const deliveries = readdirSync(new URL("../../../public/models/frontier", import.meta.url), {
      recursive: true,
      encoding: "utf8",
    })
      .map((file) => file.replace(/\\/g, "/"))
      .filter((file) => /(^|\/)(?<!\/low\/)(beast-|stragglers\/)[^/]*\.glb$/.test(file))
      .sort();
    expect(deliveries).toEqual(
      species.map((beast) => FRONTIER_BEASTS[beast].path.replace(/^\/models\/frontier\//, "")).sort(),
    );
  });

  it("keeps one ruin beast a layer and refuses a layer the table has no beast for", () => {
    expect([0, 1, 2].map((depth) => frontierBeast(depth).name)).toEqual(["Wyvern", "Ammit", "Minotaur"]);
    expect(() => frontierBeast(3)).toThrow("No ruin beast on layer 3");
    expect(() => frontierBeast(3, "camp")).toThrow("No camp beast on layer 3");
  });
  it("reads the fourth personal layer's row, what Season 0 drew there, in a game without a Deep only", () => {
    const withDeep = (store: ReturnType<typeof facts>) => {
      const original = store as { get: (model: string) => unknown };
      return { get: (model: string) => (model === "DeepRules" ? { game_id: 1 } : original.get(model)) } as never;
    };
    const fourth = (category: StructureType, guard?: TroopType) => facts(category, 3, guard);
    expect(readStandingFrontierBeast(fourth(StructureType.Camp), 1, 9)).toEqual({
      beast: "troll",
      name: BEASTS.troll.name,
      scale: beastScale(scaled(1_000)),
    });
    expect(readStandingFrontierBeast(fourth(StructureType.Rift), 1, 9)).toEqual({
      beast: "dark-fey",
      name: sharedWords.beastNames.darkFey,
      scale: beastScale(scaled(1_000)),
    });
    expect(readStandingFrontierBeast(fourth(StructureType.Ruin), 1, 9)).toEqual({
      beast: "hydra",
      name: "Hydra",
      scale: beastScale(scaled(1_000)),
    });
    expect(readStandingFrontierBeast(fourth(StructureType.Beasts, TroopType.Knight), 1, 9)).toEqual({
      beast: "cyclops",
      name: BEASTS.cyclops.name,
      scale: beastScale(scaled(1_000)),
    });
    expect(readStandingFrontierBeast(fourth(StructureType.Beasts, TroopType.Archer), 1, 9)).toEqual({
      beast: "wraith",
      name: BEASTS.wraith.name,
      scale: beastScale(scaled(1_000)),
    });
    expect(() => readStandingFrontierBeast(withDeep(fourth(StructureType.Ruin)), 1, 9)).toThrow(
      "No ruin beast on layer 3",
    );
    expect(readStandingFrontierBeast(withDeep(facts(StructureType.Ruin, 2)), 1, 9)?.name).toBe("Minotaur");
  });
  it("stands stronger beasts on the Surface the farther out, and each layer's own everywhere else", () => {
    const standing = (depth: number, stepsOut: number) =>
      (
        [
          [StructureType.Beasts, TroopType.Knight],
          [StructureType.Camp, TroopType.Knight],
          [StructureType.Rift, TroopType.Archer],
          [StructureType.Beasts, TroopType.Archer],
          [StructureType.Ruin, TroopType.Knight],
        ] as const
      ).map(
        ([category, guard]) =>
          readStandingFrontierBeast(facts(category, depth, guard, { spacing: 100, stepsOut }), 1, 9)?.name,
      );
    const { cyclops, troll, fairy, wraith, wyvern, golem, minotaur, lich, tarrasque, ettin, banshee } = BEASTS;
    const named = (...beasts: { name: string }[]) => beasts.map(({ name }) => name);
    expect(standing(0, 5)).toEqual(named(cyclops, troll, fairy, wraith, wyvern));
    expect(standing(0, 6)).toEqual(named(cyclops, golem, fairy, wraith, wyvern));
    expect(standing(0, 11)).toEqual(named(cyclops, minotaur, fairy, lich, wyvern));
    expect(standing(0, 15)).toEqual(standing(0, 11));
    expect(standing(0, 16)).toEqual(named(tarrasque, ettin, banshee, lich, wyvern));
    expect(standing(1, 16)).toEqual(standing(1, 0));
    expect(standing(2, 16)).toEqual(standing(2, 0));
  });
  it("gives every beast of the Veil the kind of that day's Veil Boss", () => {
    const inTheVeil = (category: StructureType) => {
      const store = facts(category, VEIL_DEPTH, TroopType.Knight) as { get: (model: string) => unknown };
      const withDeep = { get: (model: string) => (model === "DeepRules" ? { game_id: 1 } : store.get(model)) };
      return readStandingFrontierBeast(withDeep as never, 1, 9);
    };
    expect(inTheVeil(StructureType.VeilBoss)).toBeDefined();
    expect(inTheVeil(StructureType.Beasts)).toEqual(inTheVeil(StructureType.VeilBoss));
  });
  it("frees one pet for each of the sixteen beasts, and reads the beast back from the pet's kind", () => {
    const freeable = [...Object.values(BEASTS), VEIL_BOSSES.Basilisk];
    expect(freeable.map(petKindOf)).toEqual(freeable.map((_, index) => index + 1));
    for (const beast of freeable) expect(beastOfPetKind(petKindOf(beast)).model).toBe(beast.model);
    expect(freeable.map((beast) => beastOfPetKind(petKindOf(beast)).name).sort()).toEqual(
      Object.values(sharedWords.petNames).sort(),
    );
    expect(() => beastOfPetKind(freeable.length + 1)).toThrow("No pet of kind 17");
  });
  it("names each family's beast by layer, a stronger Loot Survivor tier deeper", () => {
    const named = (family: Parameters<typeof beastsOfFamily>[0]) => beastsOfFamily(family).map(({ name }) => name);
    expect(named("herd")).toEqual([BEASTS.cyclops.name, "Hydra", "Tarrasque"]);
    expect(named("band")).toEqual([BEASTS.wraith.name, "Banshee", "Lich"]);
    expect(named("camp")).toEqual([BEASTS.troll.name, "Golem", "Ettin"]);
    expect(named("rift")).toEqual([BEASTS.fairy.name, "Kappa", "Kitsune"]);
    expect(named("ruin")).toEqual(["Wyvern", "Ammit", "Minotaur"]);
  });
  it.each([StructureType.Camp, StructureType.Rift, StructureType.Ruin])(
    "uses the same live identity to select model and label for site %s",
    (category) => {
      const identity = readStandingFrontierBeast(facts(category, 1), 1, 9)!;
      expect(identity.name).toBe(
        category === StructureType.Camp ? "Golem" : category === StructureType.Rift ? "Kappa" : "Ammit",
      );
      expect(
        readStandingFrontierBeast(facts(category, 1, TroopType.Knight, { remaining: 0, cleared: true }), 1, 9),
      ).toBeUndefined();
    },
  );
  it.each([
    [0, BEASTS.troll, BEASTS.fairy],
    [1, BEASTS.golem, BEASTS.kappa],
    [2, BEASTS.ettin, BEASTS.kitsune],
  ])("stands the camp family's beast alone, and keeps rifts fey-guarded at layer %s", (depth, camp, rift) => {
    expect(readStandingFrontierBeast(facts(StructureType.Camp, depth), 1, 9)).toEqual({
      beast: beastModel(camp),
      name: camp.name,
      scale: beastScale(scaled(1_000)),
    });
    expect(frontierSiteComposition(StructureType.Camp)).toEqual({
      baseScale: 0,
      baseZ: 0,
      beastZ: 0,
      beastY: 0,
      largestBeastScale: LARGEST_BEAST_SCALE,
    });
    expect(readStandingFrontierBeast(facts(StructureType.Rift, depth), 1, 9)).toEqual({
      beast: beastModel(rift),
      name: rift.name,
      scale: beastScale(scaled(1_000)),
    });
    expect(frontierSiteComposition(StructureType.Rift)).toEqual({
      baseScale: 1,
      baseZ: 0,
      beastZ: 0,
      beastY: 0.2,
      largestBeastScale: LARGEST_BEAST_SCALE,
    });
  });
  it.each(RING_GUARDS.filter(({ depth }) => depth !== HOLLOW_DEPTH))(
    "tells a herd from a band, which the Veil has none of, by the same $troops troops at layer $depth, ring $ring, through casualties",
    ({ depth, troops }) => {
      for (const [guard, family] of [
        [TroopType.Knight, "herd"],
        [TroopType.Archer, depth === VEIL_DEPTH ? "herd" : "band"],
      ] as const) {
        const { name, ...row } = beastsOfFamily(family)[depth];
        const beast = beastModel(row);
        const scale = beastScale(scaled(troops));
        const read = (remaining: number, cleared = false) =>
          facts(StructureType.Beasts, depth, guard, { troops, remaining, cleared });
        expect(readStandingFrontierBeast(read(troops), 1, 9)).toEqual({ beast, name, scale });
        expect(readStandingFrontierBeast(read(1), 1, 9)).toEqual({ beast, name, scale });
        expect(readStandingFrontierBeast(read(0, true), 1, 9)).toBeUndefined();
        expect(readFrontierBeast(read(0, true), 1, 9)).toEqual({ beast, name });
        expect(iconDefinition(beastMeaning(beast)).art).toBe(`beast-${beast}`);
      }
    },
  );
  it.each(Object.values(TroopType))("stands a corrupted %s in the Hollow, by its guard, that pays nothing", (guard) => {
    const { model, name } = STRAGGLERS[guard];
    const standing = facts(StructureType.Beasts, HOLLOW_DEPTH, guard, { troops: 30_000 });
    expect(readStandingFrontierBeast(standing, 1, 9)).toEqual({ beast: model, name, scale: 1.6 });
    expect(siteReward(standing, (standing as { get: (model: string) => never }).get("ExpeditionSite"))).toBeNull();
    expect(readStandingFrontierBeast(facts(StructureType.Beasts, VEIL_DEPTH, guard), 1, 9)?.beast).not.toBe(model);
  });
  it("stands the Deep Shadow as its own row, whatever its guard", () => {
    const { model, name } = DEEP_SHADOW;
    const standing = without(facts(StructureType.DeepShadow, HOLLOW_DEPTH, undefined, { troops: 90_000 }), "Guard");
    expect(readStandingFrontierBeast(standing, 1, 9)).toEqual({ beast: model, name, scale: 1.6 });
  });
  it("names no roaming beast while its guard is unknown", () => {
    expect(readFrontierBeast(without(facts(StructureType.Beasts), "Guard"), 1, 9)).toBeUndefined();
    expect(readFrontierBeast(without(facts(StructureType.Camp), "Guard"), 1, 9)?.name).toBe(BEASTS.troll.name);
  });
  it("gives every species its own model and portrait delivery", () => {
    const species = Object.keys(FRONTIER_BEASTS) as (keyof typeof FRONTIER_BEASTS)[];
    expect(new Set(Object.values(FRONTIER_BEASTS).map((beast) => beast.path)).size).toBe(species.length);
    expect(new Set(species.map((beast) => iconDefinition(beastMeaning(beast)).art)).size).toBe(species.length);
  });
  it("does not turn ordinary neutral holdings into Frontier beasts", () => {
    expect(readStandingFrontierBeast(without(facts(StructureType.Camp), "ExpeditionSite"), 1, 9)).toBeUndefined();
    expect(readStandingFrontierBeast(facts(StructureType.Realm), 1, 9)).toBeUndefined();
  });
});

describe("a beast's size", () => {
  it("runs from 70% at 1,000 troops to 160% at 30,000, and stays there past either end", () => {
    expect([1_000, 30_000].map((troops) => beastScale(scaled(troops)))).toEqual([
      expect.closeTo(0.7, 5),
      expect.closeTo(1.6, 5),
    ]);
    expect(beastScale(scaled(1))).toBe(beastScale(scaled(1_000)));
    expect(beastScale(scaled(200_000))).toBe(beastScale(scaled(30_000)));
  });
  it("grows by the same share, about 18%, at every doubling", () => {
    for (const troops of [1_000, 1_700, 6_000, 14_000])
      expect(beastScale(scaled(troops * 2)) / beastScale(scaled(troops))).toBeCloseTo(1.18, 2);
  });
  it("is one size for every kind of foe of the same starting troops, whatever is left of them", () => {
    const standing = (category: StructureType, remaining: number) =>
      readStandingFrontierBeast(facts(category, VEIL_DEPTH, TroopType.Knight, { troops: 8_000, remaining }), 1, 9)
        ?.scale;
    const foes = [StructureType.Camp, StructureType.Ruin, StructureType.Beasts, StructureType.VeilBoss];
    expect(foes.flatMap((foe) => [standing(foe, 8_000), standing(foe, 5)])).toEqual(
      foes.flatMap(() => [beastScale(scaled(8_000)), beastScale(scaled(8_000))]),
    );
  });
});

describe("the feature map's beast guards", () => {
  const section = readFileSync(new URL("../../../FEATURE-MAP.md", import.meta.url), "utf8")
    .split("## Frontier beast guards")[1]
    .split("\n## ")[0]
    .replace(/\s+/g, " ");

  it("names the Surface's beasts only, leaving the layers below to the table, and each roaming band's beast", () => {
    const named = Object.values(BEASTS).filter(({ name }) => section.includes(name));
    expect(named.filter(({ layer }) => layer !== 0)).toEqual([]);
    expect(named.map(({ family }) => family).sort()).toEqual(["band", "camp", "herd", "rift", "ruin"]);
    for (const family of ["herd", "band"] as const) {
      expect(section).toContain(`${frontierBeast(0, family).name} for a ${family}`);
    }
  });
});
