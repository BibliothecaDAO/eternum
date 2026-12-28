import type { AchievementPlace } from "@bibliothecadao/eternum/game-client";
import {
  BackSide,
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Path,
  PlaneGeometry,
  Shape,
  TorusGeometry,
  Vector3,
} from "three";
import { color, positionGeometry, uniform, vec4 } from "three/tsl";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { MeshBasicNodeMaterial } from "three/webgpu";

import { finishedMesh } from "@/three/structures/procgen-finish";
import { createProcgenMasonryMaterial } from "@/three/structures/procgen-masonry-material";
import { combineParts, cutStoneBlock, piece, type KitPart } from "@/three/structures/realm-kit-primitives";

import { CameraFlight } from "./camera-flight";
import type { Pose } from "./camera-pose";
import { castShafts, floatMotes, lightFire } from "./dressing";
import { castGlow } from "./glow";
import {
  cornerAt,
  DAIS,
  HALL_LIFT,
  HALL_STANDS,
  hallEntrance,
  hallPose,
  type HallThing,
  type HallView,
  PLINTH,
  SEASONS_SCALE,
  signAt,
  type SpotOnScreen,
  STANDING_PLACES,
  type TrophyStand,
} from "./hall-stands";
import { dressInColours, type FactionColours, hangBanner } from "./hall-banners";
import { laySeasonsTable, type SeasonsShown, type SeasonsTable } from "./hall-seasons";
import { joinedParts, raiseTrophy, type Trophy, type TrophyMetal } from "./hall-trophies";
import { layCarpet, stainedGlass } from "./hall-dressing";
import type { LandSet, LandStop } from "./land-set";
import { type PlaceScreen, placeScreen } from "./place";

const HALL_STOP = "hall";
const SHELL = 1.35;
const SIDES = [-1, 1] as const;
const STONE = "#b9ae9c";
const PALE = "#d3c8b3";
const DARK = "#7d7365";
const HALF = 3.3;
const SPRING = 5.7;
const APEX = 9;
const CAPITAL = 4.2;
const BAYS = [6.6, 3.6, 0.6, -2.4, -5.4];
const BACK = -7.6;

const arcPoints = (half: number, spring: number, apex: number, steps = 12) =>
  Array.from({ length: steps * 2 + 1 }, (_, index) => {
    const share = index / steps - 1;
    const x = share * half;
    const rise = (1 - Math.abs(share) ** 1.75) ** 0.72;
    return [x, spring + (apex - spring) * rise] as const;
  });

const arch = (half: number, thick: number, depth: number, spring = SPRING, apex = APEX): BufferGeometry => {
  const outer = arcPoints(half + thick, spring, apex + thick);
  const inner = arcPoints(half, spring, apex).reverse();
  const shape = new Shape();
  [...outer, ...inner].forEach(([x, y], index) => (index ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  const geometry = new ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
};

const lancet = (half: number, foot: number, spring: number, apex: number) => {
  const path = new Path();
  path.moveTo(-half, foot);
  for (const [x, y] of arcPoints(half, spring, apex)) path.lineTo(x, y);
  path.lineTo(half, foot);
  path.closePath();
  return path;
};

const arcade = () => {
  const [near, far] = [BAYS[0]! + 3, BAYS[BAYS.length - 1]! - 2.2];
  const shape = new Shape();
  shape.moveTo(-near, CAPITAL);
  shape.lineTo(-near, SPRING);
  shape.lineTo(-far, SPRING);
  shape.lineTo(-far, CAPITAL);
  for (const z of BAYS.slice().reverse().slice(0, -1)) {
    const middle = -(z + 1.5);
    for (const [x, y] of arcPoints(1.08, CAPITAL, 5.4).reverse()) shape.lineTo(middle + x, y);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, { depth: 0.46, bevelEnabled: false });
  geometry.translate(0, 0, -0.23);
  geometry.rotateY(Math.PI / 2);
  return geometry;
};

const column = (x: number, z: number): KitPart[] => [
  piece(cutStoneBlock(1.06, 0.42, 1.06), DARK, x, 0.2, z),
  piece(new CylinderGeometry(0.46, 0.52, 0.22, 12), PALE, x, 0.5, z),
  piece(new CylinderGeometry(0.33, 0.37, 3.1, 12), STONE, x, 2.1, z),
  ...[0, 1, 2, 3].map((shaft) => {
    const turn = (shaft / 4) * Math.PI * 2 + Math.PI / 4;
    return piece(
      new CylinderGeometry(0.11, 0.12, 3.2, 8),
      PALE,
      x + Math.cos(turn) * 0.36,
      2.1,
      z + Math.sin(turn) * 0.36,
    );
  }),
  piece(new CylinderGeometry(0.56, 0.4, 0.34, 12), PALE, x, 3.82, z),
  piece(cutStoneBlock(1.15, 0.26, 1.15), DARK, x, 4.1, z),
];

const stonework = (): KitPart[] => {
  const floor = Array.from({ length: 13 }, (_, col) =>
    Array.from({ length: 22 }, (_, row) =>
      piece(
        cutStoneBlock(0.96, 0.16, 0.96),
        (col + row) % 2 ? "#6f675e" : (col * 7 + row * 3) % 5 ? "#8b8174" : "#978b79",
        (col - 6) * 0.98,
        0,
        10.5 - row * 0.98,
      ),
    ),
  ).flat();
  const back = new Shape([
    ...[
      [-6.4, 0],
      [-6.4, 10],
      [6.4, 10],
      [6.4, 0],
    ].map(([x, y]) => ({ x, y }) as never),
  ]);
  back.holes.push(lancet(0.78, 2.5, 4.5, 6.2));
  for (const side of SIDES) {
    const path = new Path();
    path.setFromPoints(
      lancet(0.42, 2.7, 4, 5.2)
        .getPoints(1)
        .map(({ x, y }) => ({ x: x + side * 1.75, y }) as never),
    );
    back.holes.push(path);
  }
  const wall = new ExtrudeGeometry(back, { depth: 0.5, bevelEnabled: false });
  wall.translate(0, 0, BACK - 0.5);
  return [
    ...floor,
    piece(wall, STONE),
    ...BAYS.flatMap((z) => SIDES.flatMap((side) => column(side * HALF, z))),
    ...BAYS.map((z) => piece(arch(HALF - 0.2, 0.36, 0.5), PALE, 0, 0, z)),
    ...SIDES.map((side) => piece(arcade(), STONE, side * HALF, 0, 0)),
    ...SIDES.map((side) => piece(cutStoneBlock(0.62, 0.16, 18), PALE, side * HALF, SPRING, 1)),
    piece(arch(0.78, 0.2, 0.24, 4.5, 6.2), PALE, 0, 0, BACK + 0.08),
    ...SIDES.map((side) => piece(arch(0.42, 0.15, 0.2, 4, 5.2), PALE, side * 1.75, 0, BACK + 0.08)),
  ];
};

const windowsAlong = (side: number) => {
  const [wide, tall] = [1.1, 2.5];
  const windows = stainedGlass(wide, tall, ["#ffc46c", "#f08f48", "#ffe7a8"], side < 0 ? 1.5 : 0.75);
  windows.geometry = mergeGeometries(
    [5.1, 2.1, -0.9, -3.9].map((z) =>
      new PlaneGeometry(wide, tall).rotateY(-side * Math.PI * 0.5).translate(side * 5.54, 3, z),
    ),
  );
  return windows;
};

const asOneCarpet = (carpets: readonly Mesh[]): Mesh => {
  const [first] = carpets;
  const whole = new Mesh(
    mergeGeometries(
      carpets.map((carpet) => {
        carpet.updateMatrix();
        return carpet.geometry.applyMatrix4(carpet.matrix);
      }),
    ),
    first!.material,
  );
  whole.receiveShadow = true;
  return whole;
};

const VELVET = new MeshStandardMaterial({ color: "#a3232f", roughness: 0.9, emissiveIntensity: 0.15 });
const IRON = new MeshStandardMaterial({ color: "#3b312b", metalness: 0.6, roughness: 0.5 });

const WAX = new MeshStandardMaterial({ color: "#f5e6c4", emissive: "#a55a1c" });

const hangChandelier = (wide: number) => {
  const group = new Group();
  const ring = new Mesh(new TorusGeometry(wide, 0.05, 8, 28), IRON);
  ring.rotation.x = Math.PI / 2;
  const chain = new Mesh(new CylinderGeometry(0.025, 0.025, 3, 6), IRON);
  chain.position.y = 1.5;
  group.add(ring, chain);
  const candles: BufferGeometry[] = [];
  for (let candle = 0; candle < 8; candle++) {
    const turn = (candle / 8) * Math.PI * 2;
    candles.push(
      new CylinderGeometry(0.05, 0.06, 0.2, 8).translate(Math.cos(turn) * wide, 0.14, Math.sin(turn) * wide),
    );
    const flame = lightFire(0.16, { deep: "#ff8f2b", bright: "#fff0c4" });
    flame.position.set(Math.cos(turn) * wide, 0.24, Math.sin(turn) * wide);
    group.add(flame);
    if (candle % 2) continue;
    const stay = new Mesh(new CylinderGeometry(0.018, 0.018, Math.hypot(wide, 0.9), 5), IRON);
    stay.position.set((Math.cos(turn) * wide) / 2, 0.45, (Math.sin(turn) * wide) / 2);
    stay.quaternion.setFromUnitVectors(
      new Vector3(0, 1, 0),
      new Vector3(-Math.cos(turn) * wide, 0.9, -Math.sin(turn) * wide).normalize(),
    );
    group.add(stay);
  }
  return group.add(new Mesh(joinedParts(candles), WAX));
};

const FOOTING = 0.25;
const FLOOR = 0.09;
const STEP = 0.55;
const FOOT_OF_ROW = 1.15;

const raiseSteps = (stands: readonly TrophyStand[]) => {
  const rows = [...new Map(stands.map((stand) => [stand.floor, stand])).values()]
    .filter(({ floor }) => floor > 0)
    .map(({ at, floor }) => ({ from: at[1] + FOOT_OF_ROW, floor }))
    .toSorted((one, other) => one.floor - other.floor);
  const parts = rows.flatMap(({ from, floor }) =>
    [0, 1].map((half) => {
      const edge = from + half * STEP;
      const deep = edge + 11;
      const top = floor - half * 0.3 + FLOOR;
      return piece(cutStoneBlock(8.7, 0.32, deep), half ? "#8d8272" : "#a99c88", 0, top - 0.16, edge - deep / 2);
    }),
  );
  const carpets = rows.map(({ from, floor }, index) => {
    const above = rows[index + 1];
    const until = above ? above.from + STEP : from - 2;
    const carpet = layCarpet(from - until, 1.7);
    carpet.position.set(0, floor + FLOOR + 0.02, (from + until) / 2);
    return carpet;
  });
  return { parts, carpets, foot: rows[0]!.from + STEP };
};

const plinthUnder = ({ at: [x, z], floor }: TrophyStand, wide: number): KitPart[] => [
  piece(cutStoneBlock(wide * 1.18, 0.16, wide * 1.18), DARK, x, floor + FLOOR + 0.08, z),
  piece(cutStoneBlock(wide, PLINTH - 0.3, wide), STONE, x, floor + FLOOR + 0.16 + (PLINTH - 0.3) / 2, z),
  piece(cutStoneBlock(wide * 1.12, 0.14, wide * 1.12), PALE, x, floor + FLOOR + PLINTH - 0.07, z),
];

const daisUnder = ({ at: [x, z], floor }: TrophyStand): KitPart[] => [
  piece(cutStoneBlock(3.4, DAIS / 2, 2.6), STONE, x, floor + FLOOR + DAIS / 4, z + 0.2),
  piece(cutStoneBlock(2.6, DAIS / 2, 2), PALE, x, floor + FLOOR + (DAIS * 3) / 4, z),
];

const CHANDELIERS = {
  phone: [],
  desktop: [
    { z: 1.2, wide: 0.95 },
    { z: -2.8, wide: 0.8 },
  ],
} as const;

const raiseShell = (size: keyof typeof CHANDELIERS) => {
  const shell = new Group();
  shell.add(finishedMesh(combineParts(stonework()), createProcgenMasonryMaterial(), "Hall stone"));
  const plain = (geometry: BufferGeometry, tone: string) =>
    new Mesh(geometry, new MeshStandardMaterial({ color: tone, roughness: 1, side: DoubleSide }));
  const ceiling = plain(arch(HALF + 0.1, 0.2, 20, SPRING, APEX + 0.15), "#6e6459");
  ceiling.position.z = 2;
  const sides = SIDES.map((side) => {
    const wall = plain(new PlaneGeometry(20, 10), "#7a6f62");
    wall.rotation.y = -side * Math.PI * 0.5;
    wall.position.set(side * 5.6, 4, 2);
    return wall;
  });
  const behind = new Mesh(
    new BoxGeometry(60, 60, 60),
    new MeshBasicNodeMaterial({ color: "#0d0a0b", side: BackSide, fog: false }),
  );
  shell.add(ceiling, behind, ...sides);
  const heart = stainedGlass(1.56, 3.8, ["#ffd37a", "#49d2c0", "#fff4cf"], 1.05);
  heart.position.set(0, 4.4, BACK - 0.2);
  shell.add(heart);
  for (const side of SIDES) {
    const pane = stainedGlass(0.84, 2.6, ["#ffb75a", "#2fa89e", "#ffe9b0"], 0.95);
    pane.position.set(side * 1.75, 3.95, BACK - 0.2);
    shell.add(pane, windowsAlong(side));
  }
  for (const { z, wide } of CHANDELIERS[size]) {
    const chandelier = hangChandelier(wide);
    chandelier.position.set(0, 6.1, z);
    shell.add(chandelier);
  }
  if (size === "desktop")
    shell.add(
      castShafts(
        [2.1, -0.9, -3.9].map((z) => ({
          from: new Vector3(-5.4, 4.6, z),
          to: new Vector3(1.2, 0, z + 1.2),
          wide: 1.9,
        })),
        { color: "#ffca7c", power: 0.2 },
      ),
    );
  for (const part of [ceiling, ...sides, behind]) part.castShadow = false;
  shell.scale.setScalar(SHELL);
  return shell;
};

const TORCH = { up: 3.3, out: 0.75 } as const;

const holdTorch = (side: number, z: number) => {
  const torch = new Group();
  const cup = new Mesh(new CylinderGeometry(0.17, 0.09, 0.3, 8), IRON);
  const arm = new Mesh(new CylinderGeometry(0.035, 0.035, 0.6, 6), IRON);
  arm.rotation.z = (side * Math.PI) / 3;
  arm.position.set(side * 0.24, -0.2, 0);
  const flame = lightFire(0.62);
  flame.position.y = 0.05;
  torch.add(cup, arm, flame);
  torch.position.set(side * (HALF * SHELL - TORCH.out), TORCH.up, z);
  return torch;
};

interface HallRoom {
  hall: Group;
  trophies: ReadonlyMap<AchievementPlace, Trophy>;
  news: ReadonlyMap<AchievementPlace, Object3D>;
  wearColours: ReturnType<typeof dressInColours>;
  seasons: SeasonsTable;
  standing: ReadonlyMap<HallThing, Group>;
}

const newsOver = ({ at: [x, z], floor, tall }: TrophyStand): Object3D => {
  const news = new Group();
  const foot = floor + PLINTH;
  const halo = castGlow("#ffd27a", tall * 0.95, 0.75);
  halo.rotation.x = 0;
  halo.position.set(x, foot + tall * 0.5, z - 0.9);
  news.add(
    halo,
    floatMotes(new Vector3(x, foot, z), new Vector3(1.8, tall + 0.6, 1.4), 46, {
      color: "#ffd98a",
      power: 5,
      size: 0.07,
      rise: 0.16,
      flicker: 0.6,
    }),
  );
  return news;
};

async function raiseHall(phone: boolean, breathe: () => Promise<void>): Promise<HallRoom> {
  const size = phone ? "phone" : "desktop";
  const stands = HALL_STANDS[size];
  const hall = new Group();
  hall.add(raiseShell(size));
  await breathe();
  const { parts, carpets, foot } = raiseSteps(STANDING_PLACES.map((place) => stands[place]));
  const entrance = layCarpet(14 - foot, 1.9);
  entrance.position.set(0, FLOOR + 0.02, (14 + foot) / 2);
  const under = (place: AchievementPlace) => {
    const stand = stands[place];
    return place === "realm" ? daisUnder(stand) : plinthUnder(stand, Math.min(1.25, stand.tall * 0.56));
  };
  const stone = [...parts, ...STANDING_PLACES.flatMap(under)];
  hall.add(
    finishedMesh(combineParts(stone), createProcgenMasonryMaterial(), "Hall steps"),
    asOneCarpet([entrance, ...carpets]),
  );

  const trophies = new Map<AchievementPlace, Trophy>();
  const news = new Map<AchievementPlace, Object3D>();
  for (const place of STANDING_PLACES) {
    const stand = stands[place];
    const trophy = await raiseTrophy(place, stand.tall, VELVET);
    const [x, z] = stand.at;
    trophy.group.position.set(x, stand.floor + FLOOR + (place === "realm" ? DAIS : PLINTH), z);
    trophy.group.rotation.y = -Math.sign(x) * (phone ? 0.28 : 0.42);
    const over = newsOver(stand);
    trophies.set(place, trophy);
    over.visible = false;
    news.set(place, over);
    hall.add(over);
    await breathe();
  }

  const seasons = laySeasonsTable(SEASONS_SCALE[size]);
  const { at, floor } = stands.seasons;
  seasons.group.position.set(at[0], floor + FLOOR, at[1]);

  const banners = SIDES.flatMap((side) =>
    (phone ? [BACK * SHELL + 0.5] : [4, -0.1, -4.2]).map((z) => {
      const hung = phone ? hangBanner(1.35, 4.4) : hangBanner(1.5, 4.6);
      hung.banner.position.set(side * (phone ? 2.4 : HALF * SHELL - 0.55), phone ? 7.4 : 6.6, z);
      hung.banner.rotation.y = phone ? 0 : -side * 0.95;
      return hung;
    }),
  );
  hall.add(...banners.map(({ banner }) => banner));
  for (const side of SIDES) {
    for (const z of [4.86, 0.81, -3.24, -7.29]) hall.add(holdTorch(side, z + 0.2));
  }
  hall.add(
    floatMotes(new Vector3(0, 0.3, -1), new Vector3(8, 7, 13), 200, {
      color: "#ffd08a",
      power: 3,
      size: 0.045,
      rise: 0.02,
      flicker: 0.5,
    }),
  );
  const standing = new Map<HallThing, Group>([
    ...[...trophies].map(([place, { group }]) => [place, group] as const),
    ["seasons", seasons.group],
  ]);
  return { hall, trophies, news, wearColours: dressInColours(banners, VELVET), seasons, standing };
}

export interface HallShown extends FactionColours {
  metals: Readonly<Record<AchievementPlace, TrophyMetal>>;
  news: readonly AchievementPlace[];
  seasons: SeasonsShown;
}

export interface HallGate {
  before: Pose;
  threshold: Pose;
}

export interface GreatHall {
  stop: LandStop;
  light: NonNullable<LandSet["light"]>;
  show(shown: HallShown): void;
  look(view: HallView): void;
  spotsOf(thing: HallThing, screen: PlaceScreen): TrophySpots;
}

export interface TrophySpots {
  sign: SpotOnScreen;
  corner: SpotOnScreen;
}

const CLEARED_AFTER_SECONDS = 0.6;
const CLEAR_OF_THE_EYE = { phone: 1, desktop: 3 } as const;
const REACHES_THE_GATE_IN = 0.9;
const GATE_SHADE = "#050303";

const shadeTheGate = () => {
  const covered = uniform(0);
  const material = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false });
  material.vertexNode = vec4(positionGeometry.xy, 0.5, 1);
  material.colorNode = color(GATE_SHADE);
  material.opacityNode = covered;
  const shade = new Mesh(new PlaneGeometry(2, 2), material);
  shade.frustumCulled = false;
  shade.renderOrder = 999;
  shade.visible = false;
  return {
    shade,
    cover: (share: number) => {
      covered.value = share;
      shade.visible = share > 0;
    },
  };
};

const standsBefore = (group: Group, chosen: Group | undefined): boolean =>
  chosen !== undefined && group.position.z > chosen.position.z + 1;

const isTooNear = (group: Group, { target, distance, tilt, turn }: Pose, clear: number): boolean => {
  const eye = target[2] + distance * Math.sin(MathUtils.degToRad(tilt)) * Math.cos(MathUtils.degToRad(turn));
  return eye < group.position.z + clear;
};

const walkBetweenViews = () => {
  let view: HallView = null;
  let walk: CameraFlight | null = null;
  let walked = Infinity;
  const pose = (screen: PlaceScreen): Pose => walk?.pose ?? hallPose(view, screen);
  return {
    pose,
    to(next: HallView) {
      if (next === view) return;
      const from = pose(placeScreen());
      view = next;
      walked = 0;
      walk = new CameraFlight({ pose: from, worn: {}, behind: null }, String(next), {
        view: () => ({ rest: hallPose(view, placeScreen()) }),
        wear: () => {},
        standAt: () => {},
      });
    },
    advance(seconds: number) {
      walked += seconds;
      walk?.advance(seconds);
      if (walk?.hasLanded) walk = null;
    },
    reached: (): HallThing | null =>
      view === null || view === "panel" || walked < CLEARED_AFTER_SECONDS ? null : view,
  };
};

export const greatHall = (phone: boolean, { before, threshold }: HallGate): GreatHall => {
  let room: HallRoom | null = null;
  let asked: HallShown | null = null;
  const standAsAsked = () => {
    if (!room || !asked) return;
    const { metals, news, seasons } = asked;
    for (const [place, { cast }] of room.trophies) cast(metals[place]);
    for (const [place, over] of room.news) over.visible = news.includes(place);
    room.seasons.show(seasons);
    room.wearColours(asked);
  };
  const gate = shadeTheGate();
  const walk = walkBetweenViews();
  const clear = CLEAR_OF_THE_EYE[phone ? "phone" : "desktop"];
  const clearTheWay = ({ standing, seasons }: HallRoom) => {
    const reached = walk.reached();
    const chosen = reached === null ? undefined : standing.get(reached);
    const pose = walk.pose(placeScreen());
    for (const group of standing.values())
      group.visible = group === chosen || !(standsBefore(group, chosen) || isTooNear(group, pose, clear));
    if (chosen) seasons.group.visible = chosen === seasons.group;
  };
  return {
    light: {
      at: [0, HALL_LIFT + (phone ? 6.4 : 5), phone ? 3.4 : 4.4],
      tint: "#ffd9a8",
      power: phone ? 26 : 30,
      reach: 17,
      stop: HALL_STOP,
    },
    stop: {
      mood: "candle",
      hidesTheRest: true,
      view: (screen) => ({
        rest: walk.pose(screen),
        arriving: [{ pose: before, seconds: REACHES_THE_GATE_IN }],
        door: {
          threshold,
          within: hallEntrance(screen),
          cover: gate.cover,
        },
      }),
      async dress({ add, each, overAll, breathe }) {
        const raised = await raiseHall(phone, breathe);
        raised.hall.position.y = HALL_LIFT + FOOTING;
        add(raised.hall);
        for (const [thing, group] of raised.standing) {
          group.position.y += HALL_LIFT + FOOTING;
          add(group, thing);
        }
        overAll(gate.shade);
        each((seconds) => {
          walk.advance(seconds);
          clearTheWay(raised);
        });
        room = raised;
        standAsAsked();
      },
    },
    look: walk.to,
    spotsOf: (thing, screen) => {
      const whole = hallPose(null, screen);
      return { sign: signAt(thing, whole, screen), corner: cornerAt(thing, whole, screen) };
    },
    show(shown) {
      asked = shown;
      standAsAsked();
    },
  };
};
