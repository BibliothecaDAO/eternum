import type { AchievementPlace } from "@bibliothecadao/eternum/game-client";
import {
  BackSide,
  BoxGeometry,
  type BufferGeometry,
  Color,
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
  SRGBColorSpace,
  Texture,
  TextureLoader,
  TorusGeometry,
  Vector3,
} from "three";
import {
  color,
  fract,
  hash,
  mix,
  mx_fractal_noise_float,
  positionGeometry,
  positionLocal,
  positionWorld,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec2,
  vec3,
  vec4,
} from "three/tsl";
import { MeshBasicNodeMaterial, MeshStandardNodeMaterial, type Node } from "three/webgpu";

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
  type TrophyStand,
} from "./hall-stands";
import { laySeasonsTable, type SeasonsShown, type SeasonsTable } from "./hall-seasons";
import { raiseTrophy, type Trophy, type TrophyMetal } from "./hall-trophies";
import type { LandSet, LandStop } from "./land-set";
import { type PlaceScreen, placeScreen } from "./place";
import type { ThingName } from "./things";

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

export const stainedGlass = (wide: number, tall: number, tones: readonly [string, string, string], power: number) => {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide, fog: false });
  const at = uv()
    .mul(vec2(wide * 3.4, tall * 2.6))
    .toVar();
  const slant = vec2(at.x.add(at.y), at.x.sub(at.y)).mul(0.72);
  const cell = slant.floor();
  const within = fract(slant).sub(0.5).abs();
  const lead = smoothstep(0.42, 0.46, within.x.max(within.y));
  const pick = hash(cell.x.mul(17).add(cell.y.mul(59)).add(301));
  const pane = mix(
    mix(color(tones[0]), color(tones[1]), smoothstep(0.3, 0.45, pick)),
    color(tones[2]),
    smoothstep(0.72, 0.8, pick),
  );
  const uneven = mx_fractal_noise_float(vec3(at.mul(1.6), 2), 3)
    .mul(0.35)
    .add(0.9);
  const heart = smoothstep(0.75, 0.05, uv().sub(vec2(0.5, 0.55)).length())
    .mul(0.8)
    .add(0.6);
  material.colorNode = mix(pane.mul(uneven).mul(heart).mul(power), color("#1a120c"), lead);
  return new Mesh(new PlaneGeometry(wide, tall), material);
};

export const layCarpet = (long = 15.5, wide = 1.8) => {
  const material = new MeshStandardNodeMaterial({ roughness: 0.95 });
  const side = uv().x.sub(0.5).abs();
  const trim = smoothstep(0.4, 0.405, side).mul(smoothstep(0.465, 0.46, side));
  const weave = fract(uv().y.mul(long * 1.1));
  const diamond = smoothstep(0.17, 0.15, uv().x.sub(0.5).abs().mul(1.3).add(weave.sub(0.5).abs().mul(0.45)));
  const hollow = smoothstep(0.1, 0.12, uv().x.sub(0.5).abs().mul(1.3).add(weave.sub(0.5).abs().mul(0.45)));
  const nap = mx_fractal_noise_float(positionWorld.mul(9), 2).mul(0.14).add(1);
  const gold = trim.add(diamond.mul(hollow).mul(0.75)).clamp(0, 1);
  material.colorNode = mix(color("#96202c"), color("#e3a83f"), gold).mul(nap);
  material.metalnessNode = gold.mul(0.4);
  const carpet = new Mesh(new PlaneGeometry(wide, long), material);
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.1, 10.6 - long / 2);
  carpet.receiveShadow = true;
  return carpet;
};

const VELVET = new MeshStandardMaterial({ color: "#a3232f", roughness: 0.9, emissiveIntensity: 1 });
const IRON = new MeshStandardMaterial({ color: "#3b312b", metalness: 0.6, roughness: 0.5 });

const hangChandelier = (wide: number) => {
  const group = new Group();
  const ring = new Mesh(new TorusGeometry(wide, 0.05, 8, 28), IRON);
  ring.rotation.x = Math.PI / 2;
  const chain = new Mesh(new CylinderGeometry(0.025, 0.025, 3, 6), IRON);
  chain.position.y = 1.5;
  group.add(ring, chain);
  for (let candle = 0; candle < 8; candle++) {
    const turn = (candle / 8) * Math.PI * 2;
    const wax = new Mesh(
      new CylinderGeometry(0.05, 0.06, 0.2, 8),
      new MeshStandardMaterial({ color: "#f5e6c4", emissive: "#a55a1c" }),
    );
    wax.position.set(Math.cos(turn) * wide, 0.14, Math.sin(turn) * wide);
    const flame = lightFire(0.16, { deep: "#ff8f2b", bright: "#fff0c4" });
    flame.position.set(Math.cos(turn) * wide, 0.24, Math.sin(turn) * wide);
    group.add(wax, flame);
    if (candle % 2) continue;
    const stay = new Mesh(new CylinderGeometry(0.018, 0.018, Math.hypot(wide, 0.9), 5), IRON);
    stay.position.set((Math.cos(turn) * wide) / 2, 0.45, (Math.sin(turn) * wide) / 2);
    stay.quaternion.setFromUnitVectors(
      new Vector3(0, 1, 0),
      new Vector3(-Math.cos(turn) * wide, 0.9, -Math.sin(turn) * wide).normalize(),
    );
    group.add(stay);
  }
  return group;
};

const FOOTING = 0.25;
const FLOOR = 0.09;
const STEP = 0.55;
const FOOT_OF_ROW = 1.15;

const hangBanner = (wide: number, tall: number) => {
  const geometry = new PlaneGeometry(wide, tall, 10, 24);
  const spots = geometry.attributes.position!;
  for (let index = 0; index < spots.count; index++) {
    const down = 0.5 - spots.getY(index) / tall;
    const beyond = Math.max(0, (down - 0.86) / 0.14);
    const outward = Math.abs(spots.getX(index)) / (wide / 2);
    spots.setY(index, spots.getY(index) + (1 - outward) * -wide * 0.32 * beyond);
  }
  const cloth = uniform(new Color("#5a4a3c"));
  const material = new MeshStandardNodeMaterial({ side: DoubleSide, roughness: 0.9 });
  const crestAt = vec2(
    uv().x.sub(0.5).mul(1.35).add(0.5),
    uv()
      .y.sub(0.4)
      .mul((1.35 * tall) / wide)
      .add(0.5),
  );
  const crest = texture(new Texture(), crestAt);
  const marks = uniform(0);
  const within = (at: Node<"float">) => smoothstep(0, 0.02, at).mul(smoothstep(1, 0.98, at));
  const inside = within(crestAt.x).mul(within(crestAt.y));
  const down = uv().y.oneMinus();
  const folds = sin(uv().x.mul(17).add(down.mul(2)))
    .mul(0.16)
    .add(0.92);
  const edge = uv().x.sub(0.5).abs();
  const trim = smoothstep(0.435, 0.445, edge)
    .add(smoothstep(0.975, 0.98, uv().y))
    .clamp(0, 1);
  const dyed = mix(cloth, color("#f0bd4e"), trim);
  const painted = mix(dyed, crest.rgb.mul(1.2), crest.a.mul(inside).mul(marks)).mul(folds);
  material.positionNode = positionLocal.add(
    vec3(0, 0, sin(uv().x.mul(5).add(down.mul(4)).sub(time.mul(1.1))).mul(down.mul(0.07))),
  );
  material.colorNode = painted;
  material.emissiveNode = painted.mul(0.3);
  const banner = new Mesh(geometry, material);
  banner.castShadow = banner.receiveShadow = true;
  const wear = (hex: string, sign: Texture | null) => {
    cloth.value.set(hex).multiplyScalar(0.55);
    marks.value = sign ? 1 : 0;
    if (sign) crest.value = sign;
  };
  return { banner, wear };
};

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

const raiseShell = () => {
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
    shell.add(pane);
    for (const z of [5.1, 2.1, -0.9, -3.9]) {
      const window = stainedGlass(1.1, 2.5, ["#ffc46c", "#f08f48", "#ffe7a8"], side < 0 ? 1.5 : 0.75);
      window.rotation.y = -side * Math.PI * 0.5;
      window.position.set(side * 5.54, 3, z);
      shell.add(window);
    }
  }
  for (const [z, wide] of [
    [1.2, 0.95],
    [-2.8, 0.8],
  ] as const) {
    const chandelier = hangChandelier(wide);
    chandelier.position.set(0, 6.1, z);
    shell.add(chandelier);
  }
  shell.add(
    castShafts(
      [
        ...[2.1, -0.9, -3.9].map((z) => ({
          from: new Vector3(-5.4, 4.6, z),
          to: new Vector3(1.2, 0, z + 1.2),
          wide: 1.9,
        })),
      ],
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

const PLACES = [
  "realm",
  "surface",
  "dark",
  "veil",
  "hollow",
  "deep",
  "rivals",
] as const satisfies readonly AchievementPlace[];

interface HallRoom {
  hall: Group;
  trophies: ReadonlyMap<AchievementPlace, Trophy>;
  news: ReadonlyMap<AchievementPlace, Object3D>;
  banners: readonly ReturnType<typeof hangBanner>[];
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
  hall.add(raiseShell());
  await breathe();
  const { parts, carpets, foot } = raiseSteps(PLACES.map((place) => stands[place]));
  const entrance = layCarpet(14 - foot, 1.9);
  entrance.position.set(0, FLOOR + 0.02, (14 + foot) / 2);
  const under = (place: AchievementPlace) => {
    const stand = stands[place];
    return place === "realm" ? daisUnder(stand) : plinthUnder(stand, Math.min(1.25, stand.tall * 0.56));
  };
  const stone = [...parts, ...PLACES.flatMap(under)];
  hall.add(finishedMesh(combineParts(stone), createProcgenMasonryMaterial(), "Hall steps"), entrance, ...carpets);

  const trophies = new Map<AchievementPlace, Trophy>();
  const news = new Map<AchievementPlace, Object3D>();
  for (const place of PLACES) {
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
  return { hall, trophies, news, banners, seasons, standing };
}

export interface HallShown {
  metals: Readonly<Record<AchievementPlace, TrophyMetal>>;
  news: readonly AchievementPlace[];
  seasons: SeasonsShown;
  colour: string | null;
  signUrl: string | null;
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
  isStanding(thing: HallThing): boolean;
  spotsOf(thing: HallThing, screen: PlaceScreen): TrophySpots;
}

export interface TrophySpots {
  sign: SpotOnScreen;
  corner: SpotOnScreen;
}

const NO_FACTION = "#7c6a52";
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

const wearColours = ({ banners }: HallRoom, { colour, signUrl }: HallShown): void => {
  const wear = (sign: Texture | null) => banners.forEach((hung) => hung.wear(colour ?? NO_FACTION, sign));
  VELVET.color.set(colour ?? NO_FACTION).multiplyScalar(0.7);
  VELVET.emissive.copy(VELVET.color);
  wear(null);
  if (!signUrl) return;
  void new TextureLoader().loadAsync(signUrl).then((sign) => {
    sign.colorSpace = SRGBColorSpace;
    wear(sign);
  });
};

export const greatHall = (phone: boolean, { before, threshold }: HallGate): GreatHall => {
  let room: HallRoom | null = null;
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
      at: [0, HALL_LIFT + 5, phone ? 3.4 : 4.4],
      tint: "#ffd9a8",
      power: phone ? 22 : 30,
      reach: 17,
      stop: HALL_STOP,
    },
    stop: {
      mood: "candle",
      hidesTheRest: true,
      view: (screen) => ({
        rest: walk.pose(screen),
        door: {
          arriving: [{ pose: before, seconds: REACHES_THE_GATE_IN }],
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
          add(new Group().add(group), thing as unknown as ThingName);
        }
        overAll(gate.shade);
        each((seconds) => {
          walk.advance(seconds);
          clearTheWay(raised);
        });
        room = raised;
      },
    },
    look: walk.to,
    isStanding: (thing) => room?.standing.get(thing)?.visible ?? true,
    spotsOf: (thing, screen) => {
      const whole = hallPose(null, screen);
      return { sign: signAt(thing, whole, screen), corner: cornerAt(thing, whole, screen) };
    },
    show(shown) {
      if (!room) return;
      for (const [place, { cast }] of room.trophies) cast(shown.metals[place]);
      for (const [place, over] of room.news) over.visible = shown.news.includes(place);
      room.seasons.show(shown.seasons);
      wearColours(room, shown);
    },
  };
};
