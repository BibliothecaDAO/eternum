import { beastOfModel, type HexPosition, TroopTier } from "@bibliothecadao/types";
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Euler,
  type Group,
  HemisphereLight,
  Light,
  type Material,
  Matrix4,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  Points,
  Scene,
  Texture,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";

import { playSound } from "@/audio/sound-cues";
import { ClipTroopArmyLayer } from "@/three/characters/clip-troops/clip-troop-army-layer";
import { configureWorldSunShadows } from "@/three/effects/world-sun-shadows";
import { settledRenderProfile } from "@/three/render-profile";
import { ShadowRefreshPolicy } from "@/three/shadow-refresh-policy";
import { prepareBuildingModel } from "@/three/scenes/hexception-models";
import { FRONTIER_BEASTS } from "@/three/structures/frontier-beast";
import { createHyperstructureKitInPieces } from "@/three/structures/hyperstructure-kit";
import { HyperstructureModel } from "@/three/structures/hyperstructure-model";
import { RiggedBeastActor } from "@/three/structures/rigged-beasts";
import { SettlementModel } from "@/three/structures/settlement-model";
import { isProceduralModelPath } from "@/three/structures/procedural-model-resolver";
import { createSpireKit } from "@/three/structures/spire-kit";
import { isGroundLight } from "@/three/structures/procgen-ground-light";
import { SpireModel } from "@/three/structures/spire-model";
import { createStructureModel } from "@/three/structures/structure-model-factory";
import { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import { SHADOW_ONLY_LAYER } from "@/three/terrain/terrain-prop-pools";
import type { TerrainPropView } from "@/three/terrain/terrain-prop-view";
import type { PreparedTerrainPage } from "@/three/terrain/terrain-types";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { latticeToWorld } from "@/three/utils/hex-lattice";
import { fetchModel, modelPath } from "@/three/utils/model-url";
import { qualityModelPath } from "@/three/utils/quality-model";
import { releaseDrawnObject } from "@/three/utils/release-drawn-object";
import { worldOrigin } from "@/three/world-origin";

import { OUTSIDE, type Stops, type Worn } from "./camera-flight";
import { type Pose, setCameraToPose } from "./camera-pose";
import { sceneLightOf } from "@/three/scene-light";
import { lightFromTheFront } from "./front-light";
import { type Growth, growthFile, type Land, landFile, pageOf, unpackGrowth, unpackLand } from "./ground-file";
import { groundRequest, GROUNDS } from "./grounds";
import { joinStill } from "./join-still";
import type { Fronted, LandSet, Piece } from "./land-set";
import { blendMoods, type Mood, MoodSky, sunWay } from "./mood-sky";
import { MOODS } from "./moods";
import { raisePeaks } from "./peaks";
import type { Place, PlaceBuilding, PlaceFiles, PlaceScreen } from "./place";
import { standThings, type ThingName, type Things } from "./things";

const KEPT_SHADOW_GAP_MS = 200;
const SHADOW_HALF = { least: 6, most: 20 };
const HEARTH = { warmth: 0.75, power: 1.8 };
const TUFT_RELIEF = 0.007;

type LandModels = ReadonlyMap<string, GLTF>;

interface LandParts {
  models: LandModels;
  land: Land;
  growth: Growth;
}

const withoutGroundLight = (kit: Object3D): void => {
  const lit: Mesh[] = [];
  kit.traverse((part) => {
    if (part instanceof Mesh && isGroundLight(part)) lit.push(part);
  });
  lit.forEach((light) => light.removeFromParent());
};

export const landPlace = (set: LandSet, stand: (screen: PlaceScreen) => Pose): PlaceFiles => {
  let loading: Promise<LandParts> | null = null;
  const load = () => (loading ??= loadLand(set).catch(forgetFailure));
  const forget = () => {
    loading = null;
  };
  const forgetFailure = (error: unknown): never => {
    forget();
    throw error;
  };
  return {
    load: async () => void (await load()),
    forget,
    async build(building) {
      const parts = await load();
      forget();
      return await buildLand(building, set, parts, stand);
    },
  };
};

const loadLand = async (set: LandSet): Promise<LandParts> => {
  const [models, land, growth] = await Promise.all([
    loadModels(set),
    groundFile(qualityModelPath(landFile(GROUNDS[set.ground].shape))).then((file) => unpackLand(file, nextTask)),
    groundFile(modelPath(growthFile(set.ground))).then(unpackGrowth),
  ]);
  return { models, land, growth };
};

const groundFile = async (path: string): Promise<ArrayBuffer> => {
  const response = await fetchModel(path);
  if (!response.ok) throw new Error(`The launcher's ground did not load: ${path} (${response.status})`);
  return response.arrayBuffer();
};

const loadModels = async ({ pieces }: LandSet): Promise<LandModels> => {
  const paths = [...new Set(pieces.filter(({ building }) => !building).map(({ path }) => path))];
  const load = async (path: string) => [path, await gltfLoader.loadAsync(path)] as const;
  const loadInTurn = async (built: readonly string[]) => {
    const models: Awaited<ReturnType<typeof load>>[] = [];
    for (const path of built) {
      models.push(await load(path));
      await nextTask();
    }
    return models;
  };
  const fetched = paths.filter((path) => !isProceduralModelPath(path));
  const [files, models] = await Promise.all([
    Promise.all(fetched.map(load)),
    loadInTurn(paths.filter(isProceduralModelPath)),
  ]);
  return new Map([...files, ...models]);
};

const nextTask = () => new Promise<void>((resolve) => void setTimeout(resolve));

type StandingModel = {
  group: Group;
  setCount(count: number): void;
  setMatrixAt(index: number, matrix: Matrix4): void;
  updateAnimations(delta: number): void;
  dispose(): void;
};

async function buildLand(
  { compile, screen, emblemUrl, breathe, isWanted, built }: PlaceBuilding,
  set: LandSet,
  { models, land, growth }: LandParts,
  stand: (screen: PlaceScreen) => Pose,
): Promise<Place> {
  const mood = MOODS[set.mood];
  let wornMood: Mood = mood;
  const { lightModels, keepsLandShadow, visuals } = settledRenderProfile();
  const { shadows, landShadowMapSize } = visuals;
  const scene = new Scene();
  const resting = new PerspectiveCamera();
  setCameraToPose(resting, stand(screen()));
  const terrain = new ProceduralTerrain({
    compilePipelines: compile,
    scene,
    look: { tuftRelief: TUFT_RELIEF, water: "water" in mood ? mood.water : null, land: "wildLand" },
    lightPropsFrom: lightModels ? resting.position : null,
    pagesHeld: 1,
  });
  const lights = {
    sun: new DirectionalLight(),
    ambient: new AmbientLight(),
    hemisphere: new HemisphereLight(),
  };
  const sky = new MoodSky(scene, mood);
  const updates: ((delta: number) => void)[] = [];
  const looks: ((view: TerrainPropView) => void)[] = [];
  const releases = [...models.values()].map((gltf) => () => releaseMeshes(gltf.scene));

  const named = new Map<ThingName, Object3D[]>();
  const name = (thing: ThingName | undefined, objects: readonly Object3D[]) => {
    if (thing) named.set(thing, [...(named.get(thing) ?? []), ...objects]);
  };
  let things: Things | undefined;
  const stopOf = new Map<Object3D, string>();
  const keepFor = (stop: string | undefined, object: Object3D) => {
    if (stop) stopOf.set(object, stop);
  };

  const dispose = () => {
    things?.dispose();
    releaseMeshes(scene);
    for (const giveBack of releases) giveBack();
    terrain.dispose();
    lights.sun.shadow.dispose();
    sky.dispose();
    scene.clear();
  };

  const shadowRefresh = new ShadowRefreshPolicy();
  let whatStands: readonly Object3D[] = [];
  let stoodAt = OUTSIDE;
  let isStill = true;
  let shownStops = "";
  const viewOf = (stop: string) => set.stops?.[stop]?.view(screen()) ?? { rest: stand(screen()) };
  const showOnly = (stops: readonly string[]) => {
    const hidesTheRest = (stop: string) => Boolean(set.stops?.[stop]?.hidesTheRest);
    const isShown = (object: Object3D) => {
      const stop = stopOf.get(object);
      return stop ? stops.includes(stop) : !stops.every(hidesTheRest);
    };
    for (const object of whatStands) object.visible = isShown(object);
    shadowRefresh.markMovingCasters();
  };
  const wear = (worn: Worn) => {
    const stops = Object.keys(worn).toSorted();
    wornMood = blendMoods(
      stops.map((stop) => ({ mood: MOODS[set.stops?.[stop]?.mood ?? set.mood], weight: worn[stop]! })),
    );
    sky.wear(wornMood);
    if (shownStops === stops.join()) return;
    shownStops = stops.join();
    showOnly(stops);
  };
  const stops: Stops | undefined = set.stops && {
    view: viewOf,
    wear: (worn) => {
      isStill = false;
      wear(worn);
    },
    standAt: (stop) => {
      isStill = true;
      stoodAt = stop;
      wear({ [stop]: 1 });
    },
  };
  const refreshShadow = ({ shadow, target }: DirectionalLight, delta: number) => {
    shadow.autoUpdate = delta === 0;
    if (keepsLandShadow) shadowRefresh.markCameraCell(Math.round(target.position.x), Math.round(target.position.z));
    else shadowRefresh.markMovingCasters();
    if (shadowRefresh.consumeRefresh(delta * 1000, keepsLandShadow ? KEPT_SHADOW_GAP_MS : 0)) shadow.needsUpdate = true;
  };
  const surfaceAt = (x: number, z: number) => terrain.sampleHeight(x, z);
  const spotOf = ({
    hex: [col, row],
    nudge: [right, near] = [0, 0],
    lift = 0,
  }: Pick<Piece, "hex" | "nudge" | "lift">) => {
    const { x, z } = latticeToWorld(col, row);
    return new Vector3(x + right, surfaceAt(x + right, z + near) + 0.02 + lift, z + near);
  };
  const placeOf = ({ yaw = 0, scale = 1, ...at }: Omit<Piece, "path">) =>
    new Matrix4()
      .makeRotationY(yaw)
      .scale(new Vector3(scale, scale, scale))
      .setPosition(spotOf(at));

  const standModel = async (model: StandingModel, at: Omit<Piece, "path"> & Fronted, finish?: () => void) => {
    releases.push(() => model.dispose());
    model.setCount(1);
    model.setMatrixAt(0, placeOf(at));
    finish?.();
    if (at.front) {
      const { from, ...light } = at.front;
      lightFromTheFront([model.group], spotOf(at).add(new Vector3(...from)), light);
    }
    await compile(model.group, scene);
    scene.add(model.group);
    keepFor(at.stop, model.group);
    name(at.thing, [model.group]);
    updates.push((delta) => model.updateAnimations(delta));
  };
  const standBuilding = async (source: Group, at: Piece) => {
    const model = prepareBuildingModel(source);
    model.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
    });
    model.applyMatrix4(placeOf(at));
    await compile(model, scene);
    scene.add(model);
    keepFor(at.stop, model);
  };
  const standPiece = async (piece: Piece) => {
    if (piece.building) return standBuilding((await gltfLoader.loadAsync(piece.path)).scene, piece);
    const gltf = models.get(piece.path);
    if (!gltf) throw new Error(`The land was built before ${piece.path} was loaded`);
    const model = createStructureModel(gltf, piece.path, 1, piece.path);
    if (model instanceof SettlementModel) {
      if (piece.order) model.setOrderAt(0, piece.order);
      await model.prepare();
    }
    await standModel(model, piece);
  };
  const standTower = async ({ progress, design = 17, ...at }: LandSet["towers"][number]) => {
    const model = new HyperstructureModel(1, await createHyperstructureKitInPieces(breathe));
    return standModel(model, at, () =>
      model.setConstructionAt(0, { entityId: design, progress, completed: progress === 100 }),
    );
  };
  const standSpire = ({ layer, bareGround, ...at }: LandSet["spires"][number]) => {
    const kit = createSpireKit(layer);
    if (bareGround) withoutGroundLight(kit.scene);
    return standModel(new SpireModel(kit, 1), at);
  };

  const eye = new PerspectiveCamera();
  const standBeasts = async () => {
    if (!set.beasts?.length) return;
    for (const { species, yaw = 0, scale = 1, ...at } of set.beasts) {
      const template = await gltfLoader.loadAsync(FRONTIER_BEASTS[species].path);
      const actor = new RiggedBeastActor(template, species, { castShadow: true });
      releases.push(() => {
        actor.dispose();
        releaseMeshes(template.scene);
      });
      actor.setPlacement(spotOf(at), yaw, beastOfModel(species).scale * scale);
      await compile(actor.root, scene);
      scene.add(actor.root);
      updates.push((delta) => actor.update(delta, null));
    }
  };

  const { troopScale = 1 } = set;
  const parade = new Scene();
  parade.scale.setScalar(troopScale);
  scene.add(parade);
  const troops = new ClipTroopArmyLayer(parade, compile);
  releases.push(() => troops.dispose());
  const standTroops = async () => {
    troops.setShadowsEnabled(true);
    await troops.prewarmTemplates(new Set(set.troops.map(({ category }) => category)));
    const standing = set.troops.map((troop) => ({
      entityId: troop.id,
      category: troop.category,
      tier: TroopTier.T1,
      motion: "idle" as const,
      groundSpeed: 0,
      position: spotOf(troop).divideScalar(troopScale),
      skin: troop.skin,
      rotation: new Euler(0, troop.yaw ?? 0, 0),
      color: troop.color,
    }));
    updates.push((delta) => {
      troops.sync(standing);
      troops.update(delta);
    });
  };

  const lightHeart = () => {
    if (!set.light) return;
    const lamp = sceneLightOf(scene);
    if (!lamp) return void updates.push(warmLights(set.light.tint));
    if (!lamp.claim(set)) return;
    const { at, tint, power, reach } = set.light;
    lamp.light.color.set(tint);
    lamp.light.position.set(...at);
    Object.assign(lamp.light, { intensity: power, distance: reach });
  };

  const warmLights = (tint: string) => {
    const warm = new Color(tint);
    return () => {
      for (const light of [lights.sun, lights.ambient]) {
        light.color.lerp(warm, HEARTH.warmth);
        light.intensity *= HEARTH.power;
      }
    };
  };

  try {
    lightHeart();
    configureWorldSunShadows(lights.sun, shadows, landShadowMapSize);
    lights.sun.shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
    scene.add(lights.sun, lights.sun.target, lights.ambient, lights.hemisphere);
    terrain.setQuality("high");
    terrain.setGridAtRest(0);
    if (compile.blocksFrames?.() && screen().phone) terrain.keepAnimalsAway();
    await terrain.loadProps();
    await layGround(terrain, () => pageOf(groundRequest(set.ground), land, growth));
    scene.add(terrain.object3d);
    if ("peaks" in mood) scene.add(raisePeaks(mood.peaks, set.heart ?? [0, 0], set.open ?? (() => 1)));
    const readyInTurn = async (objects: readonly Object3D[]) => {
      for (const object of objects) {
        if (!isWanted()) return;
        await compile(object, scene);
        await breathe();
      }
    };
    const standDressing = async () => {
      const before = new Set(scene.children);
      await set.dress({
        add: (object, thing, stop) => {
          scene.add(object);
          keepFor(stop, object);
          name(thing, [object]);
        },
        each: (update) => void updates.push(update),
        seen: (look) => void looks.push(look),
        lightModels,
        heightAt: surfaceAt,
        toSun: sunWay(mood),
        emblemUrl,
        phone: screen().phone,
        breathe,
      });
      const dressing = () => scene.children.filter((object) => !before.has(object));
      for (const [thing, objects] of named) {
        const joined = joinStill(objects.filter((object) => !before.has(object)));
        joined.forEach((mesh) => {
          scene.add(mesh);
          keepFor(stopOf.get(objects[0]!), mesh);
        });
        name(thing, joined);
      }
      const ofThings = new Set([...named.values()].flat());
      const still = Map.groupBy(
        dressing().filter((object) => !ofThings.has(object)),
        (object) => stopOf.get(object),
      );
      for (const [stop, objects] of still)
        for (const joined of joinStill(objects)) {
          scene.add(joined);
          keepFor(stop, joined);
        }
      await readyInTurn(dressing());
    };
    const drawnGround = [...terrain.object3d.children, ...scene.children].filter(
      (object) => object !== terrain.object3d && !(object instanceof Light) && showsSomething(object),
    );
    const pieces: readonly (() => Promise<void>)[] = [
      () => readyInTurn(drawnGround),
      ...set.pieces.map((piece) => () => standPiece(piece)),
      ...set.towers.map((tower) => () => standTower(tower)),
      ...set.spires.map((spire) => () => standSpire(spire)),
      standTroops,
      standBeasts,
      standDressing,
    ];
    for (const [index, standOne] of pieces.entries()) {
      if (!isWanted()) break;
      await standOne();
      shadowRefresh.markMovingCasters();
      built((index + 1) / pieces.length);
      await breathe();
    }
    whatStands = scene.children.filter((object) => !(object instanceof Light) && object !== terrain.object3d);
    if (named.size > 0) things = standThings(scene, named, () => playSound("scene.point"));
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    scene,
    things: things && { ...things, at: (...where) => (isStill ? things!.at(...where) : null) },
    stops,
    stand: () => viewOf(stoodAt).rest,
    shown: () => {
      terrain.tintWhatStandsOnIt();
      things?.stood();
    },
    rested: () => {
      terrain.letAnimalsIn();
      shadowRefresh.markMovingCasters();
    },
    advance(delta, pose) {
      const { target, distance } = pose;
      setCameraToPose(eye, pose);
      lights.sun.target.position.set(...target);
      spreadShadow(lights.sun, distance);
      refreshShadow(lights.sun, delta);
      sky.dress(lights, delta);
      const { width, height } = screen();
      eye.aspect = width / height;
      const view = terrain.drawPropsSeenFrom(eye, lights.sun);
      if (view) for (const look of looks) look(view);
      for (const update of updates) update(delta);
      terrain.update(delta);
      things?.advance(delta, pose);
    },
    lens: ({ distance }) => ({ focus: distance, depth: distance * 0.45, bokeh: 0, grade: wornMood.grade }),
    dispose,
  };
}

const showsSomething = (object: Object3D): boolean =>
  object.visible && (object instanceof Mesh || object instanceof Points || object.children.some(showsSomething));

const isDrawnAround = ({ col, row }: HexPosition, { origin }: PreparedTerrainPage): boolean =>
  origin.col === col && origin.row === row;

async function layGround(terrain: ProceduralTerrain, drawnHere: () => PreparedTerrainPage): Promise<void> {
  const ground = drawnHere();
  const fog = await terrain.prepareFogMaskAsync([ground]);
  if (!isDrawnAround(worldOrigin(), ground)) return layGround(terrain, drawnHere);
  terrain.present([ground], fog);
}

function spreadShadow({ shadow }: DirectionalLight, distance: number): void {
  const half = Math.min(SHADOW_HALF.most, Math.max(SHADOW_HALF.least, distance));
  if (shadow.camera.right === half) return;
  Object.assign(shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1 });
  shadow.camera.updateProjectionMatrix();
}

function releaseMeshes(root: Object3D): void {
  root.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat() as Material[]) {
      for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
      material.dispose();
    }
  });
  releaseDrawnObject(root);
}
