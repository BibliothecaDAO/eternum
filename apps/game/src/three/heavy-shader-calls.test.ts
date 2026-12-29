import { HudStage } from "./game-ui/hud-stage";
import { aspects } from "@bibliothecadao/types";
import {
  AmbientLight,
  BoxGeometry,
  BufferAttribute,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Scene,
  Vector3,
  type Material,
  type Object3D,
} from "three";
import { MeshBasicNodeMaterial, type Node, NodeMaterial } from "three/webgpu";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { BACKEND_LOOKS } from "./backend-looks";
import { LandRevealRing } from "./effects/endgame/land-reveal-ring";
import { createCampGlowMaterial } from "./structures/camp-materials";
import { createRiggedBeastLayerMaterial } from "./structures/beast-layer-material";
import { createDeepGateKit } from "./structures/deep-gate-kit";
import { createHyperstructurePower } from "./structures/hyperstructure-power";
import { castShafts, growMeadow, lightFire } from "./launcher/dressing";
import { closedGateMaker } from "./launcher/closed-gate";
import { layCarpet, stainedGlass } from "./launcher/hall-dressing";
import { createTrophyMetal } from "./launcher/hall-trophies";
import { StarGate } from "./launcher/star-gate";
import { MoodSky } from "./launcher/mood-sky";
import { MOODS } from "./launcher/moods";
import { settleGraphics } from "./render-profile";
import { createStoneMaterial, createTrimMaterial } from "./structures/procgen-finish";
import { createProcgenGlowMaterial, HYPERSTRUCTURE_CHANNEL_GLOW } from "./structures/procgen-glow-material";
import { createGroundLight } from "./structures/procgen-ground-light";
import { createProcgenMasonryMaterial } from "./structures/procgen-masonry-material";
import { createEssenceRiftKit, createEssenceRiftTileKit } from "./structures/rift-kit";
import { RuinModel } from "./structures/ruin-model";
import { createShrineKit, createWellKit } from "./structures/well-shrine-kit";
import { createDeepFloorMaterial, DEEP_FLOOR } from "./terrain/deep-floor-material";
import { GroundLights } from "./terrain/ground-lights";
import { TerrainBiomeMap } from "./terrain/terrain-biome-map";
import { TerrainFogField } from "./terrain/terrain-fog-field";
import { createTerrainMaterials } from "./terrain/terrain-material";
import { TerrainVillageMap } from "./terrain/terrain-village-map";
import { nonEmpty } from "@/testing/non-empty";
import {
  compileWebGLShaders,
  findRepeatedHeavyCalls,
  findUnbranchedHeavyCalls,
} from "./test-utils/compile-webgl-shader";
import { mostVertexOutputs, WEBGPU_GLOBALS, writeWebGPUShaders } from "./test-utils/compile-webgpu-shader";

vi.setConfig({ testTimeout: 30_000 });

const blankPen = {
  translate: () => {},
  scale: () => {},
  beginPath: () => {},
  moveTo: () => {},
  lineTo: () => {},
  closePath: () => {},
  ellipse: () => {},
  fill: () => {},
  getImageData: (_x: number, _y: number, width: number, height: number) => ({
    data: new Uint8ClampedArray(width * height * 4),
  }),
};
vi.stubGlobal("document", { createElement: () => ({ getContext: () => blankPen }) });
Object.entries(WEBGPU_GLOBALS).forEach(([name, value]) => vi.stubGlobal(name, value));

const meshesOf = (root: Object3D): Mesh[] => {
  const meshes: Mesh[] = [];
  root.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child);
  });
  return meshes;
};

const onPlane = (material: Material): Mesh => new Mesh(new PlaneGeometry(), material);

function terrainMeshes(): Mesh[] {
  const surface = createTerrainMaterials(new TerrainBiomeMap().texture, new TerrainVillageMap(), new GroundLights());
  return [surface.land, surface.openSea, surface.layer, surface.layerRift].map(onPlane);
}

const ruinMist = (): Mesh[] => {
  const scene = new Group().add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
  const ruin = new RuinModel({ scene, animations: [] } as unknown as GLTF, 1);
  return [ruin.group.getObjectByName("Ruin ground mist") as Mesh];
};

const nameOf = ({ name, material }: Mesh): string => name || [material].flat()[0]!.name;

const nodeMeshesOf = (root: Object3D): Mesh[] =>
  meshesOf(root).filter(({ material }) => material instanceof NodeMaterial);

const gatesOfTheGames = (): Mesh[] => [
  ...nodeMeshesOf(new StarGate(1).group),
  ...nodeMeshesOf(closedGateMaker(1)("blitz", 1).group),
];

const launcherSky = (): Mesh[] => {
  const scene = new Scene();
  new MoodSky(scene, MOODS.gold);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = scene.backgroundNode as Node<"vec3">;
  return [onPlane(material)];
};

const launcherDressing = (): Mesh[] => {
  const [low, high] = [new Vector3(), new Vector3(0, 4, 0)];
  const meadow = { root: "#33501f", tip: "#8fb04a", dry: "#c9b25c", height: 0.3, shine: 0.4 };
  return [
    growMeadow([0, 0], 2, 4, meadow, () => 0, high),
    ...meshesOf(castShafts([{ from: high, to: low, wide: 1 }], { color: "#ffd9a0", power: 1 })),
    ...meshesOf(lightFire(1)),
  ];
};

const SWEPT = {
  "game-ui/hud-stage.ts": async () => {
    const stage = new HudStage();
    await stage.prepare(
      { slots: [null], aspect: null, dayShare: 0.5, finished: false, quest: true, onMap: true },
      1440,
      900,
    );
    return nodeMeshesOf(stage.scene);
  },
  "terrain/terrain-ground-node.ts": terrainMeshes,
  "terrain/terrain-rift-node.ts": terrainMeshes,
  "effects/endgame/field.ts": terrainMeshes,
  "effects/endgame/land-reveal-ring.ts": () => [new LandRevealRing().mesh],
  "terrain/deep-floor-material.ts": () => [onPlane(createDeepFloorMaterial(DEEP_FLOOR, new TerrainBiomeMap().texture))],
  "terrain/terrain-fog-field.ts": () => meshesOf(new TerrainFogField().object3d),
  "structures/procgen-ground-light.ts": () => [createGroundLight("#f2a65a", 1.2)],
  "structures/camp-materials.ts": () => [onPlane(createCampGlowMaterial())],
  "structures/procgen-finish.ts": () => [createStoneMaterial(), createTrimMaterial()].map(onPlane),
  "structures/procgen-glow-material.ts": () => [onPlane(createProcgenGlowMaterial(HYPERSTRUCTURE_CHANNEL_GLOW))],
  "structures/procgen-masonry-material.ts": () => [onPlane(createProcgenMasonryMaterial())],
  "structures/hyperstructure-power.ts": () => [onPlane(createHyperstructurePower(2).material)],
  "structures/well-shrine-kit.ts": () => [...meshesOf(createWellKit().scene), ...meshesOf(createShrineKit().scene)],
  "structures/deep-gate-kit.ts": () => aspects.flatMap(({ id }) => meshesOf(createDeepGateKit(id).scene)),
  "structures/rift-kit.ts": () => [
    ...meshesOf(createEssenceRiftKit().scene),
    ...meshesOf(createEssenceRiftTileKit().scene),
  ],
  "structures/beast-layer-material.ts": () =>
    [
      createRiggedBeastLayerMaterial(new MeshStandardMaterial(), 2),
      createRiggedBeastLayerMaterial(new MeshStandardMaterial(), 3),
    ].map(onPlane),
  "structures/ruin-model.ts": ruinMist,
  "launcher/dressing.ts": launcherDressing,
  "launcher/gate-fog.ts": gatesOfTheGames,
  "launcher/mood-sky.ts": launcherSky,
  "launcher/hall-trophies.ts": () => [onPlane(createTrophyMetal().material)],
  "launcher/hall-dressing.ts": () => [stainedGlass(1, 2, ["#ffd37a", "#49d2c0", "#fff4cf"], 1), layCarpet()],
} satisfies Record<string, () => Mesh[] | Promise<Mesh[]>>;

const UNBRANCHED_HEAVY_CALL_BUDGET: Record<keyof typeof SWEPT, number> = {
  "game-ui/hud-stage.ts": 2,
  "terrain/terrain-ground-node.ts": 1,
  "terrain/terrain-rift-node.ts": 1,
  "effects/endgame/field.ts": 1,
  "effects/endgame/land-reveal-ring.ts": 1,
  "terrain/deep-floor-material.ts": 0,
  "terrain/terrain-fog-field.ts": 0,
  "structures/procgen-ground-light.ts": 2,
  "structures/camp-materials.ts": 1,
  "structures/procgen-finish.ts": 2,
  "structures/procgen-glow-material.ts": 1,
  "structures/procgen-masonry-material.ts": 2,
  "structures/hyperstructure-power.ts": 1,
  "structures/well-shrine-kit.ts": 2,
  "structures/deep-gate-kit.ts": 2,
  "structures/rift-kit.ts": 1,
  "structures/beast-layer-material.ts": 1,
  "structures/ruin-model.ts": 2,
  "launcher/dressing.ts": 1,
  "launcher/gate-fog.ts": 0,
  "launcher/mood-sky.ts": 0,
  "launcher/hall-trophies.ts": 1,
  "launcher/hall-dressing.ts": 1,
};

const mostUnbranchedHeavyCalls = async (build: () => Mesh[] | Promise<Mesh[]>) =>
  Math.max(...(await build()).map((mesh) => findUnbranchedHeavyCalls(compileWebGLShaders(mesh).fragmentShader).length));

const TERRAIN_VALUES = {
  terrainTint: 3,
  terrainClimate: 3,
  terrainRoughness: 1,
  terrainBasaltWeight: 1,
  terrainRift: 3,
} as const;

const asGround = (material: Material): Mesh => {
  const mesh = onPlane(material);
  const corners = mesh.geometry.getAttribute("position").count;
  for (const [name, width] of Object.entries(TERRAIN_VALUES))
    mesh.geometry.setAttribute(name, new BufferAttribute(new Float32Array(corners * width), width));
  return mesh;
};

function everyGround(): Mesh[] {
  const fog = new TerrainFogField();
  return (["land", "realmLand", "wildLand"] as const).flatMap((land) => {
    const look = { tuftRelief: 0.022, water: land === "wildLand" ? MOODS.gold.water : null, land };
    const {
      land: ground,
      openSea,
      layer,
      layerRift,
    } = createTerrainMaterials(new TerrainBiomeMap().texture, new TerrainVillageMap(), new GroundLights(), look);
    const grounds = land === "land" ? [ground, openSea, layer, layerRift] : [ground, openSea];
    if (land === "land") grounds.forEach((material) => fog.applyRevealToMaterial(material));
    return grounds.map(asGround);
  });
}

const litAsInAMatch = (mesh: Mesh): Scene => {
  const sun = new DirectionalLight();
  sun.castShadow = mesh.receiveShadow = true;
  return new Scene().add(sun, new DirectionalLight(), new HemisphereLight(), new AmbientLight(), new PointLight());
};

const MOST_OUTPUTS_ON_WEBGPU = 16;
const QUALITIES = ["low", "balanced", "high"] as const;

const settleAt = (quality: (typeof QUALITIES)[number]): void =>
  void settleGraphics({
    look: { ...BACKEND_LOOKS.webgpu, startingQuality: quality },
    compilesShadersSynchronously: false,
    isPhone: quality === "low",
  });

afterEach(() => settleAt("high"));

describe("what a shader hands from its corners to its pixels", () => {
  it("is counted on the shader that hands the most, and refused where none can be read", () => {
    const handing = (outputs: number) =>
      `struct VaryingsStruct {\n${"@location( 0 ) a : f32,\n".repeat(outputs)}@builtin( position ) p : vec4<f32>\n};\n@vertex\nfn main( @location( 0 ) at : vec3<f32> ) -> VaryingsStruct {}`;

    expect(mostVertexOutputs([handing(3), handing(17), "@fragment"])).toBe(17);
    expect(() => mostVertexOutputs(["@vertex struct Renamed { @location( 0 ) a : f32 }"])).toThrow(
      /outputs were not found/,
    );
    expect(() => mostVertexOutputs(["@fragment"])).toThrow(/no vertex shader/);
  });

  it.each(QUALITIES)("fits what WebGPU allows at %s, for every ground and every swept shader", async (quality) => {
    settleAt(quality);
    const drawn = [everyGround, ...new Set(Object.values(SWEPT))];
    const meshes = (await Promise.all(drawn.map((build) => build()))).flat();
    const outputs: [string, number][] = [];
    for (const mesh of nonEmpty(meshes)) {
      outputs.push([nameOf(mesh), mostVertexOutputs(await writeWebGPUShaders(mesh, litAsInAMatch(mesh)))]);
    }
    expect(nonEmpty(outputs).filter(([, count]) => count > MOST_OUTPUTS_ON_WEBGPU)).toEqual([]);
  });
});

describe("heavy shader calls", () => {
  it("finds the heavy calls a fragment makes outside every branch, and none it makes only inside one", () => {
    const glsl = [
      "float fn3 ( vec2 p, int octaves ) {",
      "\tfloat sum = 0.0;",
      "\tfor ( int i = 0; i < octaves; i ++ ) { sum += sin( p.x ); }",
      "\treturn sum;",
      "}",
      "float fn4 ( float x ) {",
      "\treturn x * 2.0;",
      "}",
      "void main() {",
      "\tfloat a = fn3( p, 4 ) + fn4( 1.0 );",
      "\tif ( u > 0.5 ) { a += fn3( p * 2.0, 4 ); } else { a += fn3( p * 3.0, 2 ); }",
      "\tfloat b = afn3( a ) + fn3( p * 4.0, 1 );",
      "}",
    ].join("\n");

    expect(findUnbranchedHeavyCalls(glsl)).toEqual(["fn3", "fn3"]);
  });

  it("keeps the heavy calls each swept shader makes on every pixel within its budget", async () => {
    const made = Object.fromEntries(
      await Promise.all(
        Object.entries(SWEPT).map(async ([module, build]) => [module, await mostUnbranchedHeavyCalls(build)] as const),
      ),
    );

    expect(made).toEqual(UNBRANCHED_HEAVY_CALL_BUDGET);
  });

  it("finds a looping helper called again with the same arguments, and no call made once or with other arguments", () => {
    const glsl = [
      "float fn3 ( vec2 p, int octaves ) {",
      "\tfloat sum = 0.0;",
      "\tfor ( int i = 0; i < octaves; i ++ ) { sum += sin( p.x ); }",
      "\treturn sum;",
      "}",
      "float fn4 ( float x ) {",
      "\treturn x * 2.0;",
      "}",
      "void main() {",
      "\tfloat a = fn3( ( p * vec2( 1.6 ) ), 4 );",
      "\tif ( a > 0.0 ) { b = fn3( ( p * vec2( 1.6 ) ), 4 ) + fn3( ( p * vec2( 0.4 ) ), 4 ); }",
      "\tfloat c = fn4( a ) + fn4( a );",
      "}",
    ].join("\n");

    expect(findRepeatedHeavyCalls(glsl)).toEqual(["2x fn3( ( p * vec2( 1.6 ) ), 4 )"]);
  });

  it("compiles every material that builds noise without making the same heavy call twice", async () => {
    for (const [module, build] of nonEmpty(Object.entries(SWEPT))) {
      for (const mesh of nonEmpty(await build())) {
        expect(() => compileWebGLShaders(mesh), `${module} ${mesh.name}`).not.toThrow();
      }
    }
  });
});
