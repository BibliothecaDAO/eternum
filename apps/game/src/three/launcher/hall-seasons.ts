import {
  type BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import { finishedMesh } from "@/three/structures/procgen-finish";
import { createProcgenMasonryMaterial } from "@/three/structures/procgen-masonry-material";
import { combineParts, piece } from "@/three/structures/realm-kit-primitives";

import { createTrophyMetal } from "./hall-trophies";

export const TABLE = 0.66;

export type PastSeason = 0 | 1;

export interface SeasonsShown {
  played: readonly PastSeason[];
  hasRank: boolean;
  hasGlory: boolean;
}

export interface SeasonsTable {
  group: Group;
  show(shown: SeasonsShown): void;
}

const SIDES = [-1, 1] as const;
const CUP_FOOT = 0.52;
const CUP = 0.84;
const ABOVE_THE_MOSS = 2;
const SHIELD = 0.8;
const ENAMEL: Record<PastSeason, string> = { 0: "#1f5a63", 1: "#5a2350" };

const joined = (parts: readonly BufferGeometry[]): BufferGeometry =>
  mergeGeometries(
    parts.map((part) => {
      const bare = part.index ? part.toNonIndexed() : part;
      bare.deleteAttribute("uv");
      return bare;
    }),
  );

const shadowed = (mesh: Mesh): Mesh => {
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};

const stoneTable = (): Mesh => {
  const stone = combineParts([
    piece(new CylinderGeometry(0.86, 0.94, 0.14, 40), "#7d7365", 0, 0.07, 0),
    piece(new CylinderGeometry(0.58, 0.68, TABLE - 0.28, 32), "#b9ae9c", 0, TABLE / 2, 0),
    piece(new CylinderGeometry(1.02, 0.92, 0.14, 48), "#d3c8b3", 0, TABLE - 0.07, 0),
    piece(new CylinderGeometry(0.27, 0.32, CUP_FOOT, 24), "#5f564c", 0, TABLE + CUP_FOOT / 2, -0.42),
  ]).translate(0, ABOVE_THE_MOSS, 0);
  const table = finishedMesh(stone, createProcgenMasonryMaterial(), "Seasons table");
  table.position.y = -ABOVE_THE_MOSS;
  return table;
};

const CUP_PROFILE = [
  [0, 0],
  [0.24, 0],
  [0.24, 0.05],
  [0.15, 0.1],
  [0.06, 0.16],
  [0.05, 0.3],
  [0.1, 0.36],
  [0.23, 0.46],
  [0.31, 0.62],
  [0.33, 0.86],
  [0.36, 0.9],
  [0.33, 0.9],
  [0.29, 0.64],
  [0, 0.5],
] as const;

const winnersCup = (): BufferGeometry => {
  const bowl = new LatheGeometry(
    CUP_PROFILE.map(([x, y]) => new Vector2(x, y)),
    40,
  );
  const handles = SIDES.map((side) =>
    new TorusGeometry(0.16, 0.032, 10, 24, Math.PI * 1.15)
      .rotateZ(side > 0 ? -Math.PI * 0.6 : Math.PI * 0.45)
      .translate(side * 0.34, 0.68, 0),
  );
  return joined([bowl, ...handles]);
};

const CROWN = { around: 0.27, band: 0.13, points: 8 } as const;

const gloryCrown = (): BufferGeometry => {
  const { around, band, points } = CROWN;
  const ring = new CylinderGeometry(around + 0.03, around, band, 40, 1, true).translate(0, band / 2, 0);
  const rims = [0, band].map((up) =>
    new TorusGeometry(around + 0.03 * (up / band), 0.024, 8, 40).rotateX(Math.PI / 2).translate(0, up, 0),
  );
  const tips = Array.from({ length: points }, (_, index) => {
    const turn = (index / points) * Math.PI * 2;
    const tall = index % 2 ? 0.17 : 0.25;
    const at = [Math.sin(turn) * (around + 0.03), Math.cos(turn) * (around + 0.03)] as const;
    return [
      new ConeGeometry(0.085, tall, 4)
        .scale(1, 1, 0.4)
        .rotateY(turn)
        .translate(at[0], band + tall / 2, at[1]),
      new SphereGeometry(0.036, 12, 10).translate(at[0], band + tall + 0.02, at[1]),
    ];
  }).flat();
  return joined([ring, ...rims, ...tips]);
};

const shieldShape = (scale: number): Shape => {
  const [wide, tall] = [0.33 * scale, 0.42 * scale];
  return new Shape()
    .moveTo(-wide, tall)
    .quadraticCurveTo(0, tall * 1.16, wide, tall)
    .lineTo(wide, 0)
    .quadraticCurveTo(wide * 0.9, -tall * 0.62, 0, -tall)
    .quadraticCurveTo(-wide * 0.9, -tall * 0.62, -wide, 0)
    .closePath();
};

const raisedFrom = (shape: Shape, depth: number, ahead: number): BufferGeometry =>
  new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    bevelSegments: 2,
  }).translate(0, 0, ahead);

const nought = (): Shape => {
  const shape = new Shape().absellipse(0, 0, 0.13, 0.19, 0, Math.PI * 2);
  shape.holes.push(new Path().absellipse(0, 0, 0.062, 0.115, 0, Math.PI * 2, true));
  return shape;
};

const one = (): Shape =>
  new Shape([
    new Vector2(-0.1, -0.19),
    new Vector2(0.11, -0.19),
    new Vector2(0.11, -0.125),
    new Vector2(0.045, -0.125),
    new Vector2(0.045, 0.19),
    new Vector2(-0.03, 0.19),
    new Vector2(-0.12, 0.12),
    new Vector2(-0.085, 0.06),
    new Vector2(-0.03, 0.095),
    new Vector2(-0.03, -0.125),
    new Vector2(-0.1, -0.125),
  ]);

const NUMERALS: Record<PastSeason, () => Shape> = { 0: nought, 1: one };

const seasonShield = (season: PastSeason): Group => {
  const { material, cast } = createTrophyMetal();
  cast("gold");
  const metal = joined([raisedFrom(shieldShape(1), 0.05, 0), raisedFrom(NUMERALS[season](), 0.03, 0.09)]);
  const enamel = new MeshStandardMaterial({
    color: ENAMEL[season],
    emissive: ENAMEL[season],
    emissiveIntensity: 0.45,
    roughness: 0.45,
  });
  return new Group().add(
    shadowed(new Mesh(metal, material)),
    shadowed(new Mesh(raisedFrom(shieldShape(0.84), 0.03, 0.05), enamel)),
  );
};

const cushion = (): Mesh =>
  shadowed(
    new Mesh(
      new SphereGeometry(0.36, 32, 16).scale(1, 0.24, 0.86),
      new MeshStandardMaterial({ color: "#3d2a66", roughness: 0.95 }),
    ),
  );

export const laySeasonsTable = (scale: number): SeasonsTable => {
  const [cupMetal, crownMetal] = [createTrophyMetal({ side: DoubleSide }), createTrophyMetal({ side: DoubleSide })];
  const cup = shadowed(new Mesh(winnersCup(), cupMetal.material));
  cup.position.set(0, TABLE + CUP_FOOT, -0.42);
  cup.scale.setScalar(CUP);
  const crown = shadowed(new Mesh(gloryCrown(), crownMetal.material));
  crown.position.set(0, TABLE + 0.16, 0.46);
  const under = cushion();
  under.position.set(0, TABLE + 0.08, 0.46);
  const shields = ([0, 1] as const).map((season, index) => {
    const shield = seasonShield(season);
    shield.position.set(SIDES[index]! * 0.66, TABLE + 0.42 * SHIELD, 0.06);
    shield.scale.setScalar(SHIELD);
    shield.rotation.set(-0.14, -SIDES[index]! * 0.34, 0);
    return { season, shield };
  });
  const group = new Group().add(stoneTable(), cup, under, crown, ...shields.map(({ shield }) => shield));
  group.scale.setScalar(scale);
  return {
    group,
    show({ played, hasRank, hasGlory }) {
      cupMetal.cast(hasRank ? "gold" : "stone");
      crownMetal.cast(hasGlory ? "gold" : "stone");
      for (const { season, shield } of shields) shield.visible = played.includes(season);
    },
  };
};
