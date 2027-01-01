import type { GroundContacts } from "../terrain/ground-contacts";
import { type HexPosition, TroopTier } from "@bibliothecadao/types";
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Euler,
  Group,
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

import { playLauncherSound } from "@/audio/launcher-sounds";
import {
  ClipTroopArmyLayer,
  type ClipTroopArmyPresentation,
} from "@/three/characters/clip-troops/clip-troop-army-layer";
import { configureWorldSunShadows } from "@/three/effects/world-sun-shadows";
import { settledRenderProfile } from "@/three/render-profile";
import { ShadowRefreshPolicy } from "@/three/shadow-refresh-policy";
import { prepareBuildingModel } from "@/three/scenes/hexception-models";
import { FRONTIER_BEASTS } from "@/three/structures/frontier-beast";
import { createHyperstructureKitInPieces } from "@/three/structures/hyperstructure-kit";
import { RiggedBeastActor } from "@/three/structures/rigged-beasts";
import { SettlementModel } from "@/three/structures/settlement-model";
import { isProceduralModelPath } from "@/three/structures/procedural-model-resolver";
import { createSpireKit } from "@/three/structures/spire-kit";
import { isGroundLight } from "@/three/structures/procgen-ground-light";
import { StandingTower } from "@/three/structures/standing-tower";
import { SpireModel } from "@/three/structures/spire-model";
import { createStructureModel } from "@/three/structures/structure-model-factory";
import { ProceduralTerrain } from "@/three/terrain/procedural-terrain";
import { SHADOW_ONLY_LAYER } from "@/three/terrain/terrain-prop-pools";
import { terrainHexToWorld } from "@/three/terrain/terrain-coordinates";
import { distanceToSea } from "@/three/terrain/terrain-shore";
import { isTerrainWaterBiome } from "@/three/terrain/terrain-water";
import type { TerrainPropView } from "@/three/terrain/terrain-prop-view";
import type { PreparedTerrainPage } from "@/three/terrain/terrain-types";
import { gltfLoader } from "@/three/utils/gltf-loader";
import { latticeToWorld } from "@/three/utils/hex-lattice";
import { fetchModel, modelPath } from "@/three/utils/model-url";
import { qualityModelPath } from "@/three/utils/quality-model";
import { releaseDrawnObject } from "@/three/utils/release-drawn-object";
import { worldOrigin } from "@/three/world-origin";

import { OUTSIDE, type Worn } from "./camera-flight";
import { type Pose, setCameraToPose } from "./camera-pose";
import { sceneLightOf } from "@/three/scene-light";
import { lightFromTheFront } from "./front-light";
import { type Growth, growthFile, type Land, landFile, pageOf, unpackGrowth, unpackLand } from "./ground-file";
import { groundRequest, GROUNDS, islandsFor } from "./grounds";
import { joinStill } from "./join-still";
import type { Fronted, LandSet, LandStop, Piece } from "./land-set";
import { blendMoods, type Mood, MoodSky, sunWay } from "./mood-sky";
import { MOODS } from "./moods";
import { raisePeaks } from "./peaks";
import type { SoldierSkins } from "./skins";
import type { LandStops, Place, PlaceBuilding, PlaceFiles, PlaceScreen } from "./place";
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

export interface LandPlace extends Place {
  dressTroops(skins: SoldierSkins): void;
}

export const landPlace = (set: LandSet, stand: (screen: PlaceScreen) => Pose): PlaceFiles<LandPlace> => {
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

type Named = Map<ThingName, Object3D[]>;

const nameIn = (named: Named, thing: ThingName | undefined, objects: readonly Object3D[]): void => {
  if (thing) named.set(thing, [...(named.get(thing) ?? []), ...objects]);
};

interface Dressing extends Pick<PlaceBuilding, "breathe" | "isWanted"> {
  into: Scene | Group;
  named: Named;
}

type StandingModel = {
  drawContacts(contacts: GroundContacts): void;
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
): Promise<LandPlace> {
  const mood = MOODS[set.mood];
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
  let wornMood: Mood = mood;
  const contactsFor: ((contacts: GroundContacts) => void)[] = [];
  const drawContacts = (contacts: GroundContacts) => {
    for (const draw of contactsFor) draw(contacts);
  };
  const updates: ((delta: number) => void)[] = [];
  const looks: ((view: TerrainPropView) => void)[] = [];
  const releases = [...models.values()].map((gltf) => () => releaseMeshes(gltf.scene));

  const named: Named = new Map();
  let things: Things | undefined;
  let isGone = false;

  const dispose = () => {
    isGone = true;
    things?.dispose();
    releaseMeshes(scene);
    for (const giveBack of releases) giveBack();
    terrain.dispose();
    lights.sun.shadow.dispose();
    sky.dispose();
    scene.clear();
  };

  const shadowRefresh = new ShadowRefreshPolicy();
  const refreshShadow = ({ shadow, target }: DirectionalLight, delta: number) => {
    shadow.autoUpdate = delta === 0;
    if (keepsLandShadow) shadowRefresh.markCameraCell(Math.round(target.position.x), Math.round(target.position.z));
    else shadowRefresh.markMovingCasters();
    if (shadowRefresh.consumeRefresh(delta * 1000, keepsLandShadow ? KEPT_SHADOW_GAP_MS : 0)) shadow.needsUpdate = true;
  };
  const surfaceAt = (x: number, z: number) => terrain.sampleHeight(x, z);
  const isSeaAt = (col: number, row: number) => {
    const { x, z } = terrainHexToWorld(col, row);
    return isTerrainWaterBiome(terrain.sampleSurface(x, z).biome);
  };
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
    nameIn(named, at.thing, [model.group]);
    contactsFor.push((contacts) => {
      if (contacts.needsBases) model.drawContacts(contacts);
    });
    updates.push((delta) => model.updateAnimations(delta));
  };
  const standBuilding = async (source: Group, at: Piece) => {
    const model = prepareBuildingModel(source);
    model.traverse((part) => {
      if (part instanceof Mesh) part.castShadow = part.receiveShadow = true;
    });
    model.applyMatrix4(placeOf(at));
    contactsFor.push((contacts) => {
      if (contacts.needsBases && model.visible) contacts.base(model.matrix, 1.5);
    });
    await compile(model, scene);
    scene.add(model);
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
    const kit = await createHyperstructureKitInPieces(design, breathe);
    const model = new StandingTower(kit, { entityId: design, matrix: placeOf(at) });
    return standModel(model, at, () =>
      model.setConstructionAt(0, { entityId: design, progress, completed: progress === 100 }),
    );
  };
  const standSpire = ({ layer, bareGround, ...at }: LandSet["spires"][number]) => {
    const kit = createSpireKit(layer);
    if (bareGround) withoutGroundLight(kit.scene);
    return standModel(new SpireModel(kit, 1), at);
  };

  const readyInTurn = async (
    objects: readonly Object3D[],
    { breathe, isWanted }: Pick<PlaceBuilding, "breathe" | "isWanted">,
  ) => {
    for (const object of objects) {
      if (!isWanted()) return;
      await compile(object, scene);
      await breathe();
    }
  };
  const standDressing = async (dress: NonNullable<LandStop["dress"]>, { into, named, breathe, isWanted }: Dressing) => {
    const before = new Set(into.children);
    const over: Object3D[] = [];
    await dress({
      add: (object, thing) => {
        into.add(object);
        nameIn(named, thing, [object]);
      },
      overAll: (object) => void over.push(object),
      each: (update) =>
        void updates.push((delta) => {
          if (into.visible) update(delta);
        }),
      seen: (look) => void looks.push(look),
      lightModels,
      heightAt: surfaceAt,
      distanceToSea: (x, z) => distanceToSea({ x, z }, isSeaAt),
      toSun: sunWay(mood),
      emblemUrl,
      phone: screen().phone,
      breathe,
    });
    const dressing = () => into.children.filter((object) => !before.has(object));
    for (const [thing, objects] of named) {
      const joined = joinStill(objects.filter((object) => !before.has(object)));
      joined.forEach((mesh) => into.add(mesh));
      nameIn(named, thing, joined);
    }
    const ofThings = new Set([...named.values()].flat());
    for (const joined of joinStill(dressing().filter((object) => !ofThings.has(object)))) into.add(joined);
    await readyInTurn([...dressing(), ...over], { breathe, isWanted });
    if (over.length > 0) scene.add(...over);
  };

  const rooms = new Map<string, Group>();
  let whatStands: readonly Object3D[] = [];
  let worn: Worn = { [OUTSIDE]: 1 };
  let shownStops = "";
  let stoodAt = OUTSIDE;
  let isStill = true;
  const viewOf = (stop: string) => set.stops?.[stop]?.view(screen()) ?? { rest: stand(screen()) };
  const showOnly = (stops: readonly string[]) => {
    if (shownStops === stops.join()) return;
    shownStops = stops.join();
    const showsTheRest = !stops.every((stop) => set.stops?.[stop]?.hidesTheRest);
    for (const object of whatStands) object.visible = showsTheRest;
    for (const [stop, room] of rooms) room.visible = stops.includes(stop);
    shadowRefresh.markMovingCasters();
  };
  const wear = (next: Worn) => {
    worn = next;
    const stops = Object.keys(worn).toSorted();
    wornMood = blendMoods(
      stops.map((stop) => ({ mood: MOODS[set.stops?.[stop]?.mood ?? set.mood], weight: worn[stop]! })),
    );
    sky.wear(wornMood);
    showOnly(stops);
  };
  const raise: LandStops["raise"] = async (stop, breathe) => {
    const dress = set.stops?.[stop]?.dress;
    if (!dress || rooms.has(stop)) return null;
    const room = new Group();
    room.name = stop;
    room.visible = false;
    const namedHere: Named = new Map();
    try {
      await standDressing(dress, { into: room, named: namedHere, breathe, isWanted: () => !isGone });
    } catch (error) {
      releaseMeshes(room);
      throw error;
    }
    if (isGone) {
      releaseMeshes(room);
      return null;
    }
    scene.add(room);
    rooms.set(stop, room);
    things?.take(namedHere);
    return room;
  };
  const drawUnseen: LandStops["drawUnseen"] = (stop, draw) => {
    const wornBefore = worn;
    wear({ [stop]: 1 });
    for (const update of updates) update(0);
    lights.sun.shadow.needsUpdate = true;
    const drawStop = () => draw(viewOf(stop).rest);
    if (things) things.warm(drawStop);
    else drawStop();
    wear(wornBefore);
  };
  const stops: LandStops | undefined = set.stops && {
    toRaise: Object.entries(set.stops).flatMap(([stop, { dress }]) => (dress ? [stop] : [])),
    raise,
    drawUnseen,
    view: viewOf,
    wear(next) {
      isStill = false;
      wear(next);
    },
    standAt(stop) {
      isStill = true;
      stoodAt = stop;
      wear({ [stop]: 1 });
    },
  };

  const eye = new PerspectiveCamera();
  const standBeasts = async () => {
    if (!set.beasts?.length) return;
    for (const { species, yaw = 0, scale = 1, ...at } of set.beasts) {
      const template = await gltfLoader.loadAsync(FRONTIER_BEASTS[species].path);
      const actor = new RiggedBeastActor(template, species);
      releases.push(() => {
        actor.dispose();
        releaseMeshes(template.scene);
      });
      actor.setPlacement(spotOf(at), yaw, scale);
      await compile(actor.root, scene);
      scene.add(actor.root);
      contactsFor.push((contacts) => actor.drawContact(contacts));
      updates.push((delta) => actor.update(delta, null));
    }
  };

  const { troopScale = 1 } = set;
  const parade = new Scene();
  parade.scale.setScalar(troopScale);
  scene.add(parade);
  const troops = new ClipTroopArmyLayer(parade, compile);
  releases.push(() => troops.dispose());
  const standing: ClipTroopArmyPresentation[] = [];
  const standTroops = async () => {
    troops.setShadowsEnabled(true);
    await troops.prewarmTemplates(new Set(set.troops.map(({ category }) => category)));
    for (const troop of set.troops)
      standing.push({
        entityId: troop.id,
        category: troop.category,
        tier: TroopTier.T1,
        motion: "idle" as const,
        groundSpeed: 0,
        position: spotOf(troop).divideScalar(troopScale),
        skin: troop.skin,
        rotation: new Euler(0, troop.yaw ?? 0, 0),
        color: troop.color,
      });
    updates.push((delta) => {
      troops.sync(standing);
      troops.update(delta);
    });
  };

  const lightHeart = () => {
    if (!set.light) return;
    const lamp = sceneLightOf(scene);
    if (!lamp) return void updates.push(warmLights(set.light));
    if (!lamp.claim(set)) return;
    const { at, tint, power, reach } = set.light;
    lamp.light.color.set(tint);
    lamp.light.position.set(...at);
    Object.assign(lamp.light, { intensity: power, distance: reach });
  };

  const warmLights = ({ tint, stop }: NonNullable<LandSet["light"]>) => {
    const warm = new Color(tint);
    return () => {
      const share = stop ? (worn[stop] ?? 0) : 1;
      for (const light of [lights.sun, lights.ambient]) {
        light.color.lerp(warm, HEARTH.warmth * share);
        light.intensity *= 1 + (HEARTH.power - 1) * share;
      }
    };
  };

  try {
    lightHeart();
    configureWorldSunShadows(lights.sun, shadows, landShadowMapSize);
    lights.sun.shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
    scene.add(lights.sun, lights.sun.target, lights.ambient, lights.hemisphere);
    terrain.setQuality("high");
    if (compile.blocksFrames?.() && screen().phone) terrain.keepAnimalsAway();
    await terrain.loadProps();
    await layGround(terrain, () => pageOf(groundRequest(set.ground), land, growth));
    scene.add(terrain.object3d);
    if ("peaks" in mood) scene.add(raisePeaks(mood.peaks, set.heart ?? [0, 0], set.open ?? (() => 1)));
    const drawnGround = [...terrain.object3d.children, ...scene.children].filter(
      (object) => object !== terrain.object3d && !(object instanceof Light) && showsSomething(object),
    );
    const pieces: readonly (() => Promise<void>)[] = [
      () => readyInTurn(drawnGround, { breathe, isWanted }),
      ...set.pieces.map((piece) => () => standPiece(piece)),
      ...set.towers.map((tower) => () => standTower(tower)),
      ...set.spires.map((spire) => () => standSpire(spire)),
      standTroops,
      standBeasts,
      () => standDressing(set.dress, { into: scene, named, breathe, isWanted }),
    ];
    for (const [index, standOne] of pieces.entries()) {
      if (!isWanted()) break;
      await standOne();
      shadowRefresh.markMovingCasters();
      built((index + 1) / pieces.length);
      await breathe();
    }
    whatStands = scene.children.filter((object) => !(object instanceof Light) && object !== terrain.object3d);
    if (named.size > 0 || set.stops) {
      const islands = islandsFor(set.ground);
      things = standThings(
        scene,
        named,
        () => playLauncherSound("ui.point"),
        islands && { isles: islands.isles, isleAt: (x, z) => (stoodAt === OUTSIDE ? islands.isleAt(x, z) : null) },
      );
    }
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    scene,
    dressTroops(skins) {
      for (const troop of standing) troop.skin = skins.get(troop.category);
    },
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
      terrain.update(delta, undefined, lights.sun, drawContacts);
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
