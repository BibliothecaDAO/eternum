import {
  BackSide,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import { DEEP_PALETTE } from "../terrain/deep-floor-material";
import { createGroundLight } from "./procgen-ground-light";
import { createStoneMaterial, createTrimMaterial, finishedMesh, wornStoneBlock } from "./procgen-finish";
import { cutStoneBlock, combineParts, type KitPart, piece } from "./realm-kit-primitives";
import { seededRandom } from "../utils/seeded-random";
import { createHoveringCrystalMaterial, phasedShard } from "./procgen-vfx";
import { bentHorn, DEEP_TRIM_GOLD, stoneBeam } from "./deep-kit-shapes";
import { BANE_HEX } from "@/tokens";

const GROUND_LIGHT_REACH = 1.3;
const HEX_TURN = Math.PI / 6;
const EGG_STRETCH = 1.15;
const SHELL_OPENING_AXIS = new Vector3(0, 0.6, 0.8);

const ROOT = "#1b1519";
const IVORY = "#d8cdb0";
const SANDSTONE = ["#d9ccae", "#cfc19f", "#e2d6ba", "#d4c6a6"];
const TIMBER = "#6a4c35";
const ESSENCE = "#a46bff";
const EGG_HOLLOW = "#3c1a6e";
const ARCHIVE_GLOW = "#e8bc58";
const MINE_GLOW = "#ff9e2c";

interface SiteParts {
  readonly stone: KitPart[];
  readonly trim: KitPart[];
  readonly crystal: KitPart[];
  readonly gem: KitPart[];
}

type SiteKit = Pick<GLTF, "scene" | "animations">;

export function createDeepAltarKit(): SiteKit {
  const parts = newParts();
  addAltarDais(parts);
  addAltarHorns(parts);
  addCrystalCluster(parts, BANE_HEX, new Vector3(0, 0.6, 0), 0.12);
  parts.gem.push(piece(socketGem(), DEEP_PALETTE.gold, 0, 0.28, 0.4));
  addRoots(parts, 0.55, 0.06);
  return assemble("deep-site-kit-altar", parts, BANE_HEX);
}

export function createDeepArchiveKit(): SiteKit {
  const parts = newParts();
  addArchiveTiers(parts);
  addArchiveStair(parts);
  addArchivePylons(parts);
  for (const side of [-1, 1]) addArchiveTablet(parts, side);
  addCrystalCluster(parts, ARCHIVE_GLOW, new Vector3(0, 0.84, 0.02), 0.11);
  parts.gem.push(piece(socketGem(), DEEP_PALETTE.gold, 0, 0.6, 0.2));
  addRoots(parts, 0.5, 0.04);
  return assemble("deep-site-kit-foundation", parts, ARCHIVE_GLOW);
}

export function createDeepCoreKit(): SiteKit {
  const parts = newParts();
  const eggs = [
    { radius: 0.3, centre: new Vector3(0, 0.62, 0) },
    { radius: 0.15, centre: new Vector3(-0.46, 0.21, 0.12) },
  ];
  addCorePedestal(parts);
  parts.gem.push(piece(socketGem(), DEEP_PALETTE.gold, 0, 0.24, 0.2));
  for (const egg of eggs) addEgg(parts, egg.radius, egg.centre);
  addShellShards(parts);
  const kit = assemble("deep-site-kit-core", parts, ESSENCE);
  for (const egg of eggs) kit.scene.add(createEggGlow(egg.radius, egg.centre));
  return kit;
}

export function createDeepMineKit(): SiteKit {
  const parts = newParts();
  addMineShaft(parts);
  addMineGantry(parts);
  addMineCart(parts, 0.42, 0.36);
  parts.trim.push(piece(new CylinderGeometry(0.006, 0.006, 0.26, 4), "#3a3540", 0, 0.94, 0));
  addCrystalCluster(parts, MINE_GLOW, new Vector3(0, 0.62, 0), 0.11);
  parts.gem.push(piece(socketGem(), DEEP_PALETTE.gold, 0, 1.1, 0.08));
  addStonePile(parts, -0.38, 0.34, 31);
  addStonePile(parts, 0.4, -0.3, 37);
  return assemble("deep-site-kit-mine", parts, MINE_GLOW);
}

function addAltarDais(parts: SiteParts): void {
  ["#2e2a35", "#36313f", "#403a4a"].forEach((tone, tier) => {
    const radius = 0.62 - tier * 0.08;
    const y = tier * 0.08;
    for (let face = 0; face < 6; face += 1) {
      const angle = (face * Math.PI) / 3 + HEX_TURN;
      const edge = radius * Math.cos(HEX_TURN);
      const slab = wornStoneBlock(radius * 0.98, 0.075, 0.12).rotateY(-angle + Math.PI / 2);
      parts.stone.push(piece(slab, tone, Math.cos(angle) * (edge - 0.06), y + 0.04, Math.sin(angle) * (edge - 0.06)));
    }
    parts.stone.push(piece(hexTier(radius - 0.1, 0.075), tone, 0, y + 0.0375, 0));
    parts.trim.push(piece(hexTier(radius + 0.004, 0.012), DEEP_TRIM_GOLD, 0, y + 0.08, 0));
  });
  for (let step = 0; step < 2; step += 1) {
    parts.stone.push(
      piece(wornStoneBlock(0.3 - step * 0.06, 0.07, 0.1), "#36313f", 0, 0.035 + step * 0.075, 0.56 - step * 0.08),
    );
  }
}

function addAltarHorns(parts: SiteParts): void {
  const height = 0.66;
  const lean = 0.12;
  const tips: Vector3[] = [];
  for (let horn = 0; horn < 6; horn += 1) {
    const angle = (horn * Math.PI) / 3;
    const inward = new Vector3(-Math.cos(angle), 0, -Math.sin(angle));
    const foot = inward.clone().multiplyScalar(-0.36).setY(0.24);
    parts.stone.push(piece(bentHorn(0.055, height, lean, 9).rotateY(Math.PI - angle), IVORY, foot.x, foot.y, foot.z));
    parts.trim.push(piece(new CylinderGeometry(0.07, 0.078, 0.04, 10), DEEP_TRIM_GOLD, foot.x, foot.y + 0.02, foot.z));
    for (const rise of [0.22, 0.44, 0.62]) {
      const at = foot
        .clone()
        .addScaledVector(inward, lean * rise * rise)
        .setY(foot.y + rise * height);
      const band = new TorusGeometry(0.058 * (1 - rise) + 0.004, 0.011, 6, 16).rotateX(Math.PI / 2);
      parts.trim.push(piece(band, DEEP_TRIM_GOLD, at.x, at.y, at.z));
      if (rise === 0.44) tips.push(at);
    }
  }
  tips.forEach((from, horn) => addChain(parts, from, tips[(horn + 1) % tips.length]));
}

function addChain(parts: SiteParts, from: Vector3, to: Vector3): void {
  const links = 6;
  for (let link = 1; link < links; link += 1) {
    const t = link / links;
    const at = from.clone().lerp(to, t);
    at.y -= Math.sin(t * Math.PI) * 0.07;
    const along = Math.atan2(to.z - from.z, to.x - from.x);
    const ring = new TorusGeometry(0.016, 0.005, 4, 8).rotateY(-along + (link % 2) * (Math.PI / 2));
    parts.trim.push(piece(ring, DEEP_TRIM_GOLD, at.x, at.y, at.z));
  }
}

function addArchiveTiers(parts: SiteParts): void {
  [0.9, 0.72, 0.56, 0.42].forEach((width, tier) => {
    const y = tier * 0.14;
    const tone = SANDSTONE[tier];
    parts.stone.push(piece(cutStoneBlock(width - 0.08, 0.14, width - 0.08), tone, 0, y + 0.07, 0));
    const blocks = 3;
    for (let block = 0; block < blocks; block += 1) {
      const along = -width / 2 + (width / blocks) * (block + 0.5);
      const span = width / blocks - 0.008;
      const shade = SANDSTONE[(tier + block) % SANDSTONE.length];
      for (const edge of [-1, 1]) {
        parts.stone.push(piece(wornStoneBlock(span, 0.132, 0.09), shade, along, y + 0.07, edge * (width / 2 - 0.045)));
        parts.stone.push(piece(wornStoneBlock(0.09, 0.132, span), shade, edge * (width / 2 - 0.045), y + 0.07, along));
      }
    }
    parts.trim.push(piece(cutStoneBlock(width + 0.012, 0.018, width + 0.012), DEEP_TRIM_GOLD, 0, y + 0.14, 0));
  });
}

function addArchiveStair(parts: SiteParts): void {
  for (let step = 0; step < 9; step += 1) {
    parts.stone.push(
      piece(wornStoneBlock(0.2, 0.05, 0.06), SANDSTONE[step % 2], 0, 0.031 + step * 0.062, 0.45 - step * 0.034),
    );
  }
  for (const side of [-1, 1]) {
    parts.trim.push(
      piece(
        stoneBeam(new Vector3(side * 0.12, 0.03, 0.47), new Vector3(side * 0.12, 0.58, 0.17), 0.018),
        DEEP_TRIM_GOLD,
      ),
    );
    parts.stone.push(piece(wornStoneBlock(0.05, 0.12, 0.05), SANDSTONE[3], side * 0.12, 0.06, 0.47));
    parts.trim.push(piece(new SphereGeometry(0.018, 8, 6), DEEP_TRIM_GOLD, side * 0.12, 0.13, 0.47));
  }
}

function addArchivePylons(parts: SiteParts): void {
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      const at = new Vector3(x * 0.4, 0, z * 0.4);
      parts.stone.push(piece(wornStoneBlock(0.08, 0.22, 0.08), SANDSTONE[2], at.x, 0.11, at.z));
      parts.stone.push(piece(new ConeGeometry(0.06, 0.08, 4).rotateY(Math.PI / 4), SANDSTONE[1], at.x, 0.26, at.z));
      parts.trim.push(piece(cutStoneBlock(0.09, 0.014, 0.09), DEEP_TRIM_GOLD, at.x, 0.22, at.z));
    }
  }
}

function addArchiveTablet(parts: SiteParts, side: number): void {
  const lean = (geometry: BufferGeometry) =>
    geometry
      .rotateZ(-side * 0.32)
      .rotateY(side * 0.2)
      .translate(side * 0.13, 0.56, -0.02);
  parts.stone.push(piece(lean(archTablet(0.22, 0.34, 0.05)), "#e6dcc4"));
  parts.trim.push(piece(lean(archTablet(0.24, 0.355, 0.03).translate(0, -0.008, -0.012)), DEEP_TRIM_GOLD));
  for (const line of [0.08, 0.12, 0.16, 0.2, 0.24]) {
    const width = line > 0.22 ? 0.08 : 0.13;
    parts.trim.push(piece(lean(cutStoneBlock(width, 0.01, 0.012).translate(0, line, 0.032)), "#8c7a58"));
  }
}

function addCorePedestal(parts: SiteParts): void {
  ["#3e4659", "#4a5368", "#566079"].forEach((tone, tier) => {
    const radius = 0.34 - tier * 0.06;
    parts.stone.push(piece(hexTier(radius, 0.07), tone, 0, tier * 0.07 + 0.035, 0));
    parts.trim.push(piece(hexTier(radius + 0.004, 0.01), DEEP_TRIM_GOLD, 0, tier * 0.07 + 0.07, 0));
  });
  parts.stone.push(piece(new CylinderGeometry(0.06, 0.09, 0.12, 8), "#4a5368", 0, 0.27, 0));
  for (let stub = 0; stub < 6; stub += 1) {
    const angle = (stub * Math.PI) / 3 + HEX_TURN;
    if (Math.sin(angle) > 0.8) continue;
    parts.stone.push(
      piece(wornStoneBlock(0.05, 0.1, 0.05), "#566079", Math.cos(angle) * 0.36, 0.05, Math.sin(angle) * 0.36, -angle),
    );
    parts.trim.push(
      piece(new OctahedronGeometry(0.02, 0), ESSENCE, Math.cos(angle) * 0.36, 0.12, Math.sin(angle) * 0.36),
    );
  }
}

function addEgg(parts: SiteParts, radius: number, centre: Vector3): void {
  parts.stone.push(piece(crackedShell(radius), "#9aa0ad", centre.x, centre.y, centre.z));
  for (const yaw of [Math.PI / 2 - 0.9, Math.PI / 2, Math.PI / 2 + 0.9]) {
    const rib = new TorusGeometry(radius * 1.03, 0.012 + radius * 0.02, 6, 32, Math.PI)
      .rotateZ(-Math.PI / 2)
      .rotateY(yaw)
      .scale(1, EGG_STRETCH, 1);
    parts.trim.push(piece(rib, DEEP_TRIM_GOLD, centre.x, centre.y, centre.z));
  }
  addCrystalCluster(parts, ESSENCE, centre, radius * 0.42);
}

function addShellShards(parts: SiteParts): void {
  const random = seededRandom(41);
  for (let shard = 0; shard < 7; shard += 1) {
    const angle = 0.6 + shard * 0.7;
    const radius = 0.3 + random() * 0.18;
    const shell = new SphereGeometry(0.06 + random() * 0.03, 6, 4, 0, 1.4, 0, 1.2).rotateX(random() * Math.PI);
    shell.computeBoundingBox();
    parts.stone.push(
      piece(shell, "#9aa0ad", Math.cos(angle) * radius, -shell.boundingBox!.min.y, Math.sin(angle) * radius * 0.8),
    );
  }
  for (const [x, z] of [
    [0.32, -0.18],
    [-0.22, -0.3],
    [0.2, 0.32],
  ]) {
    parts.crystal.push(crystalPiece(gemCrystal(0.04), ESSENCE, new Vector3(x, 0.062, z)));
  }
}

function addMineShaft(parts: SiteParts): void {
  const random = seededRandom(19);
  for (const edge of [-1, 1]) {
    for (let block = 0; block < 3; block += 1) {
      const along = -0.2 + block * 0.2;
      const tone = ["#b9b09b", "#a89f8a", "#c6bea9"][block];
      const height = 0.11 + random() * 0.03;
      parts.stone.push(piece(wornStoneBlock(0.19, height, 0.09), tone, along, height / 2, edge * 0.25));
      parts.stone.push(piece(wornStoneBlock(0.09, height, 0.15), tone, edge * 0.25, height / 2, along * 0.75));
    }
  }
  parts.stone.push(piece(cutStoneBlock(0.4, 0.02, 0.4), "#0d0b12", 0, 0.012, 0));
  for (const side of [-1, 1]) {
    parts.stone.push(
      piece(stoneBeam(new Vector3(side * 0.06, 0.0, -0.17), new Vector3(side * 0.06, 0.24, -0.21), 0.016), TIMBER),
    );
  }
  for (let rung = 0; rung < 3; rung += 1) {
    parts.stone.push(piece(cutStoneBlock(0.12, 0.012, 0.012), TIMBER, 0, 0.05 + rung * 0.07, -0.178 - rung * 0.011));
  }
}

function addMineGantry(parts: SiteParts): void {
  for (const side of [-1, 1]) {
    const x = side * 0.46;
    const apex = new Vector3(x, 1.08, 0);
    parts.stone.push(piece(stoneBeam(new Vector3(x, 0.01, -0.3), apex, 0.06), TIMBER));
    parts.stone.push(piece(stoneBeam(new Vector3(x, 0.01, 0.3), apex, 0.06), TIMBER));
    parts.stone.push(piece(stoneBeam(new Vector3(x, 0.42, -0.19), new Vector3(x, 0.42, 0.19), 0.04), TIMBER));
    parts.stone.push(piece(stoneBeam(new Vector3(x, 0.72, -0.11), new Vector3(x, 0.72, 0.11), 0.035), TIMBER));
    parts.trim.push(piece(cutStoneBlock(0.1, 0.08, 0.1), DEEP_TRIM_GOLD, x, 1.1, 0));
    for (const end of [-0.3, 0.3])
      parts.trim.push(piece(cutStoneBlock(0.09, 0.03, 0.09), DEEP_TRIM_GOLD, x, 0.015, end));
    for (const y of [0.42, 0.72]) parts.trim.push(piece(cutStoneBlock(0.07, 0.05, 0.03), DEEP_TRIM_GOLD, x, y, 0));
  }
  parts.stone.push(piece(wornStoneBlock(1.0, 0.07, 0.08), TIMBER, 0, 1.1, 0));
  parts.trim.push(piece(cutStoneBlock(0.12, 0.09, 0.1), DEEP_TRIM_GOLD, 0, 1.1, 0));
  const wheel = new TorusGeometry(0.07, 0.012, 6, 20);
  parts.trim.push(piece(wheel, "#5a4a3a", 0.18, 1.0, 0));
  for (let spoke = 0; spoke < 3; spoke += 1) {
    parts.trim.push(piece(cutStoneBlock(0.13, 0.008, 0.008).rotateZ((spoke * Math.PI) / 3), "#5a4a3a", 0.18, 1.0, 0));
  }
  parts.trim.push(piece(new CylinderGeometry(0.004, 0.004, 0.36, 4), "#c4a873", 0.25, 0.83, 0));
}

function addMineCart(parts: SiteParts, x: number, z: number): void {
  parts.stone.push(piece(wornStoneBlock(0.16, 0.08, 0.11), TIMBER, x, 0.07, z, 0.4));
  parts.trim.push(piece(cutStoneBlock(0.17, 0.012, 0.12), "#3a3540", x, 0.11, z, 0.4));
  for (const [dx, dz] of [
    [-0.05, -0.06],
    [0.05, -0.06],
    [-0.05, 0.06],
    [0.05, 0.06],
  ]) {
    const wheel = new CylinderGeometry(0.025, 0.025, 0.012, 8).rotateX(Math.PI / 2).rotateY(0.4);
    const turn = 0.4;
    const wx = x + dx * Math.cos(turn) + dz * Math.sin(turn);
    const wz = z - dx * Math.sin(turn) + dz * Math.cos(turn);
    parts.trim.push(piece(wheel, "#3a3540", wx, 0.025, wz));
  }
  for (let ore = 0; ore < 3; ore += 1) {
    parts.crystal.push(crystalPiece(gemCrystal(0.022), MINE_GLOW, new Vector3(x - 0.03 + ore * 0.03, 0.125, z)));
  }
}

function addStonePile(parts: SiteParts, x: number, z: number, seed: number): void {
  const random = seededRandom(seed);
  for (let block = 0; block < 6; block += 1) {
    const lift = block >= 4 ? 0.07 : 0;
    const bx = x + (block % 2) * 0.09 - 0.045 + (random() - 0.5) * 0.02;
    const bz = z + (Math.floor(block / 2) % 2) * 0.08 - 0.04;
    parts.stone.push(piece(wornStoneBlock(0.085, 0.07, 0.07), "#e3dac4", bx, 0.035 + lift, bz, (random() - 0.5) * 0.3));
  }
}

function addCrystalCluster(parts: SiteParts, glow: string, centre: Vector3, radius: number): void {
  parts.crystal.push(crystalPiece(gemCrystal(radius), glow, centre));
  for (let shard = 0; shard < 3; shard += 1) {
    const angle = shard * ((Math.PI * 2) / 3) + 0.4;
    const offset = radius * 1.25;
    parts.crystal.push(
      crystalPiece(
        gemCrystal(radius * 0.32),
        glow,
        new Vector3(
          centre.x + Math.cos(angle) * offset,
          centre.y - radius * 0.4 + shard * radius * 0.25,
          centre.z + Math.sin(angle) * offset * 0.6,
        ),
      ),
    );
  }
}

function addRoots(parts: SiteParts, reach: number, lift: number): void {
  for (let root = 0; root < 6; root += 1) {
    const angle = (root / 6) * Math.PI * 2 + 0.4;
    const out = (radius: number, y: number, twist: number) =>
      new Vector3(Math.cos(angle + twist) * radius, y, Math.sin(angle + twist) * radius);
    const curve = new CatmullRomCurve3([
      out(reach * 0.55, lift + 0.12, 0),
      out(reach * 0.75, lift + 0.05, 0.12),
      out(reach * 0.95, 0.02, -0.05),
      out(reach * 1.08, 0.02, 0.1),
    ]);
    parts.stone.push(piece(new TubeGeometry(curve, 14, 0.012 + (root % 2) * 0.004, 5, false), ROOT));
  }
}

function crystalPiece(geometry: BufferGeometry, glow: string, at: Vector3): KitPart {
  return piece(phasedShard(geometry, at.x * 3.1 + at.z * 1.7), glow, at.x, at.y, at.z);
}

function newParts(): SiteParts {
  return { stone: [], trim: [], crystal: [], gem: [] };
}

function assemble(name: string, parts: SiteParts, glow: string): SiteKit {
  const root = new Group();
  root.name = name;
  root.add(finishedMesh(combineParts(parts.stone), createStoneMaterial(), `${name}-stone`));
  root.add(finishedMesh(combineParts(parts.trim), createTrimMaterial(), `${name}-trim`));
  root.add(finishedMesh(combineParts(parts.crystal), createHoveringCrystalMaterial(glow), `${name}-crystal`));
  root.add(finishedMesh(combineParts(parts.gem), createGemMaterial(), `${name}-deep_gem`));
  root.add(createGroundLight(glow, GROUND_LIGHT_REACH));
  return { scene: root, animations: [] };
}

function createGemMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    name: "deep_gem",
    color: new Color(DEEP_PALETTE.gold),
    emissive: new Color(DEEP_PALETTE.gold),
    emissiveIntensity: 1.2,
    roughness: 0.18,
    metalness: 0.2,
    flatShading: true,
  });
}

function createEggGlow(radius: number, centre: Vector3): Mesh {
  const material = new MeshStandardMaterial({
    name: "Egg glow",
    color: new Color("#000000"),
    emissive: new Color(EGG_HOLLOW),
    emissiveIntensity: 1,
    side: BackSide,
  });
  const glow = new Mesh(
    new SphereGeometry(radius * 0.94, 18, 12).scale(1, EGG_STRETCH, 1).translate(centre.x, centre.y, centre.z),
    material,
  );
  glow.name = "deep-site-core-glow";
  return glow;
}

function socketGem(): BufferGeometry {
  return new OctahedronGeometry(0.05, 0).scale(1, 1.3, 0.7);
}

function gemCrystal(radius: number): BufferGeometry {
  return new OctahedronGeometry(radius, 0).scale(1, 1.55, 1);
}

function hexTier(radius: number, height: number): BufferGeometry {
  return new CylinderGeometry(radius, radius + 0.02, height, 6).rotateY(HEX_TURN);
}

function archTablet(width: number, height: number, depth: number): BufferGeometry {
  const half = width / 2;
  const shape = new Shape();
  shape.moveTo(-half, 0);
  shape.lineTo(half, 0);
  shape.lineTo(half, height - half);
  shape.absarc(0, height - half, half, 0, Math.PI, false);
  shape.lineTo(-half, 0);
  return new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.01,
    bevelThickness: 0.01,
    bevelSegments: 1,
    curveSegments: 8,
  }).translate(0, 0, -depth / 2);
}

function crackedShell(radius: number): BufferGeometry {
  const sphere = new SphereGeometry(radius, 32, 22).scale(1, EGG_STRETCH, 1).toNonIndexed();
  const position = sphere.getAttribute("position");
  const normal = sphere.getAttribute("normal");
  const keptPositions: number[] = [];
  const keptNormals: number[] = [];
  for (let face = 0; face < position.count; face += 3) {
    if (isInShellOpening(faceCentre(sphere, face), radius)) continue;
    for (let corner = face; corner < face + 3; corner += 1) {
      keptPositions.push(position.getX(corner), position.getY(corner), position.getZ(corner));
      keptNormals.push(normal.getX(corner), normal.getY(corner), normal.getZ(corner));
    }
  }
  sphere.dispose();
  const shell = new BufferGeometry();
  shell.setAttribute("position", new Float32BufferAttribute(keptPositions, 3));
  shell.setAttribute("normal", new Float32BufferAttribute(keptNormals, 3));
  return shell;
}

function faceCentre(geometry: BufferGeometry, face: number): Vector3 {
  const position = geometry.getAttribute("position");
  const centre = new Vector3();
  for (let corner = face; corner < face + 3; corner += 1) {
    centre.x += position.getX(corner) / 3;
    centre.y += position.getY(corner) / 3;
    centre.z += position.getZ(corner) / 3;
  }
  return centre;
}

function isInShellOpening(centre: Vector3, radius: number): boolean {
  const along = centre.x / radius;
  const up = centre.y / radius;
  const jag = Math.sin(along * 9 + up * 5) * 0.1 + Math.sin(up * 13 - along * 4) * 0.06;
  const facing = new Vector3(along, up / EGG_STRETCH, centre.z / radius).dot(SHELL_OPENING_AXIS);
  return facing > 0.66 + jag;
}
