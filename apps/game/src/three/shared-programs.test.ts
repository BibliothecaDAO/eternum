import { DoubleSide, Mesh, type Object3D, Scene, Vector3 } from "three";
import { MeshBasicNodeMaterial, type Node } from "three/webgpu";
import { describe, expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { castShafts, floatMotes, lightFire } from "./launcher/dressing";
import { castGlow } from "./launcher/glow";
import { MOODS, type MoodName } from "./launcher/moods";
import { MoodSky } from "./launcher/mood-sky";
import { createDeepGates } from "./structures/deep-gate-kit";
import { createGroundLight } from "./structures/procgen-ground-light";
import { EffectLight, GlowOrb, GroundGlow, NovaBeam } from "./structures/rigged-beast-vfx";
import { compileWebGLFragmentShader, compileWebGLShaders } from "./test-utils/compile-webgl-shader";

const portalOf = (root: Object3D): Mesh => {
  let portal: Mesh | null = null;
  root.traverse((child) => {
    if (child instanceof Mesh && child.name.startsWith("deep-gate-portal")) portal = child;
  });
  if (!portal) throw new Error("the gate has no portal");
  return portal;
};

const programOf = (mesh: Mesh): string => {
  const { vertexShader, fragmentShader } = compileWebGLShaders(mesh);
  return `${vertexShader}\n${fragmentShader}`;
};

const programsOf = (root: Object3D): string[] => {
  const programs: string[] = [];
  root.traverse((part) => {
    if (part instanceof Mesh) programs.push(programOf(part));
  });
  return nonEmpty(programs);
};

const hazeProgramOf = (mood: MoodName): string => {
  const scene = new Scene();
  new MoodSky(scene, MOODS[mood]);
  const material = new MeshBasicNodeMaterial();
  material.fragmentNode = scene.fogNode as unknown as Node<"vec4">;
  return compileWebGLFragmentShader(material);
};

const WARM = { halo: "#ff8844", body: "#ffaa66", core: "#ffeecc" };
const COLD = { halo: "#4488ff", body: "#66aaff", core: "#cceeff" };
const FAINT = { color: "#ffcc88", power: 1, size: 1, rise: 0.1, flicker: 0.2 };
const BRIGHT = { color: "#88ccff", power: 2, size: 3, rise: 0.4, flicker: 0.5 };
const poolOf = (colour: string, poolStrength: number) =>
  new EffectLight({ colour, intensity: 1, flicker: 0, poolStrength }, null).pool;

describe("materials that differ only by their look", () => {
  it("show both faces of each flat light in one pass and keep both passes on volumes", () => {
    const lights = [
      ...[...createDeepGates()].map(({ model }) => portalOf(model)),
      createGroundLight(WARM.body, 1.2),
      new GroundGlow(WARM).mesh,
      poolOf(COLD.body, 1),
    ];
    for (const light of nonEmpty(lights)) {
      expect(light.material).toMatchObject({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        forceSinglePass: true,
      });
    }
    for (const volume of [new NovaBeam(WARM).group, new GlowOrb(COLD).group]) {
      for (const part of nonEmpty(volume.children)) {
        expect(part).toMatchObject({ material: { side: DoubleSide, forceSinglePass: false } });
      }
    }
  });

  it("share the material for each part across gates within one arena only", () => {
    const gates = nonEmpty([...createDeepGates()]);
    const materials = (root: Object3D) =>
      new Set(
        nonEmpty(root.children).map((child) => {
          if (!(child instanceof Mesh)) throw new Error("Gate part missing");
          return child.material;
        }),
      );
    const first = materials(gates[0]!.model);
    for (const { model } of nonEmpty(gates)) {
      expect(materials(model).size).toBe(first.size);
      for (const material of nonEmpty(materials(model))) expect(first.has(material)).toBe(true);
    }
    for (const material of nonEmpty(materials([...createDeepGates()][0]!.model)))
      expect(first.has(material)).toBe(false);
    expect(new Set(gates.map(({ model }) => programOf(portalOf(model)))).size).toBe(1);
  });

  it("compile ground lights of any colour to one program", () => {
    const programs = nonEmpty(["#f2a65a", "#5ad0f2", "#b46cf0"]).map((colour) =>
      programOf(createGroundLight(colour, 1.2)),
    );

    expect(new Set(programs).size).toBe(1);
  });

  it("compile the haze of every mood to one program, so a model in two places has one", () => {
    const programs = nonEmpty(Object.keys(MOODS) as MoodName[]).map(hazeProgramOf);

    expect(new Set(programs).size).toBe(1);
  });

  it.each([
    [
      "motes",
      () => floatMotes(new Vector3(1, 2, 3), new Vector3(4, 5, 6), 1, FAINT),
      () => floatMotes(new Vector3(7, 8, 9), new Vector3(3, 2, 1), 1, BRIGHT),
    ],
    ["glows", () => castGlow("#ffcc88", 1, 1), () => castGlow("#88ccff", 2, 3)],
    ["fires", () => lightFire(1), () => lightFire(2, { deep: "#112233", bright: "#445566" })],
    ["orbs", () => new GlowOrb(WARM).group, () => new GlowOrb(COLD).group],
    ["beams", () => new NovaBeam(WARM).group, () => new NovaBeam(COLD).group],
    ["ground glows", () => new GroundGlow(WARM).mesh, () => new GroundGlow(COLD).mesh],
    ["pools of light", () => poolOf("#ffcc88", 1), () => poolOf("#88ccff", 2)],
  ])("compile two different %s to the same programs", (_kind, one, other) => {
    expect(programsOf(other())).toEqual(programsOf(one()));
  });

  it("compile every shaft of light to one program", () => {
    const shafts = castShafts(
      [
        { from: new Vector3(0, 4, 0), to: new Vector3(), wide: 1 },
        { from: new Vector3(1, 5, 0), to: new Vector3(), wide: 2 },
      ],
      { color: "#ffcc88", power: 1 },
    );
    const programs = programsOf(shafts);
    expect(programs).toHaveLength(2);
    expect(new Set(programs).size).toBe(1);
  });
});
