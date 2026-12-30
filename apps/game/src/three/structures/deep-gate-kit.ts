import { FLAT_EFFECT } from "../materials/effect-sides";
import { aspectName, aspects, type AspectId } from "@bibliothecadao/types";
import {
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  type Object3D,
  OctahedronGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from "three";
import { MeshStandardNodeMaterial, type Node } from "three/webgpu";
import {
  cos,
  float,
  fract,
  mix,
  mx_fractal_noise_float,
  mx_noise_float,
  positionLocal,
  sin,
  smoothstep,
  userData,
  vec2,
  vec3,
} from "three/tsl";
import { ASPECT_HEX } from "@/tokens";
import { mapAnimationTime } from "../effects/endgame/state";
import { createGateLights } from "./procgen-ground-light";
import { createStoneMaterial, createTrimMaterial, finishedMesh, wornStoneBlock } from "./procgen-finish";
import { combineParts, type KitPart, piece } from "./realm-kit-primitives";
import { seededRandom } from "../utils/seeded-random";
import { bentHorn, DEEP_TRIM_GOLD, stoneBeam } from "./deep-kit-shapes";

export const DEEP_GATE_HEIGHT = 1.34;

const GROUND_LIGHT_REACH = 1.2;

interface PortalLook {
  readonly core: string;
  readonly rim: string;
}

interface PortalPaint {
  readonly core: Color;
  readonly edge: Color;
  readonly centre: Vector2;
  readonly half: Vector2;
  readonly look: PortalLook;
}

interface GateParts {
  readonly stone: KitPart[];
  readonly trim: KitPart[];
  portal: BufferGeometry | null;
  portalLook: PortalLook;
}

const GATE_BUILDERS = {
  1: buildProwessGate,
  2: buildLuminaryGate,
  3: buildHavocGate,
  4: buildInsightGate,
} as const satisfies Record<AspectId, (parts: GateParts, gem: string) => void>;

export function* createDeepGates() {
  const materials = {
    light: createGateLights(GROUND_LIGHT_REACH),
    stone: createStoneMaterial(),
    trim: createTrimMaterial(),
    portal: createPortalMaterial(),
  };
  for (const { id } of aspects) yield { aspect: id, model: createDeepGate(id, materials) };
}

function createDeepGate(
  aspect: AspectId,
  materials: {
    light: (color: string) => Mesh;
    stone: MeshStandardNodeMaterial;
    trim: MeshStandardNodeMaterial;
    portal: MeshStandardNodeMaterial;
  },
): Group {
  const gem = ASPECT_HEX[aspect];
  const parts: GateParts = { stone: [], trim: [], portal: null, portalLook: { core: gem, rim: gem } };
  GATE_BUILDERS[aspect](parts, gem);
  const slug = aspectName(aspect).toLowerCase();
  const root = new Group();
  root.name = `deep-gate-kit-${slug}`;
  root.add(finishedMesh(combineParts(parts.stone), materials.stone, `deep-gate-stone-${slug}`));
  root.add(finishedMesh(combineParts(parts.trim), materials.trim, `deep-gate-aspect-${slug}`));
  const portal = finishedMesh(parts.portal!, materials.portal, `deep-gate-portal-${slug}`);
  portal.userData.deepGatePortal = portalPaint(parts.portal!, parts.portalLook);
  root.add(portal, materials.light(gem));
  return root;
}

export function paintDeepGateSide(gate: Object3D, sideHex: string | null): void {
  gate.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    const paint = part.userData.deepGatePortal as PortalPaint | undefined;
    if (!paint) return;
    paint.core.set(sideHex ?? paint.look.core);
    paint.edge.set(sideHex ?? paint.look.rim);
  });
}

function buildProwessGate(parts: GateParts, gem: string): void {
  const stones = ["#3a3f4a", "#454b57", "#30353f", "#4c5260"];
  const copper = "#b8662f";
  const random = seededRandom(11);
  const courses = [0.19, 0.18, 0.18, 0.16, 0.15];
  for (const side of [-1, 1]) {
    const x = side * 0.42;
    parts.stone.push(piece(wornStoneBlock(0.36, 0.08, 0.42), stones[2], x, 0.04, 0));
    let y = 0.08;
    courses.forEach((height, course) => {
      const width = 0.26 + random() * 0.03;
      const yaw = (random() - 0.5) * 0.05;
      const tone = (course + (side > 0 ? 1 : 0)) % 4;
      parts.stone.push(piece(wornStoneBlock(width, height - 0.008, 0.17), stones[tone], x, y + height / 2, 0.075, yaw));
      parts.stone.push(
        piece(
          wornStoneBlock(width * 0.95, height - 0.008, 0.15),
          stones[(tone + 1) % 4],
          x,
          y + height / 2,
          -0.085,
          yaw,
        ),
      );
      y += height;
    });
    for (const band of [0.36, 0.7]) {
      parts.trim.push(piece(wornStoneBlock(0.3, 0.03, 0.35), copper, x, band, 0));
      for (const along of [-0.1, 0, 0.1]) parts.trim.push(piece(rivet(0.012), copper, x + along, band, 0.178));
    }
  }
  [-0.4, 0, 0.4].forEach((x, block) =>
    parts.stone.push(piece(wornStoneBlock(block === 1 ? 0.36 : 0.42, 0.12, 0.36), stones[block + 1], x, 1.0, 0)),
  );
  for (const side of [-1, 1])
    parts.stone.push(piece(wornStoneBlock(0.62, 0.11, 0.38), stones[3], side * 0.32, 1.115, 0));
  parts.trim.push(piece(wornStoneBlock(1.24, 0.024, 0.37), copper, 0, 1.062, 0));
  parts.stone.push(piece(wornStoneBlock(0.17, 0.32, 0.4), stones[2], 0, 1.06, 0));
  for (const strap of [0.97, 1.16]) parts.trim.push(piece(wornStoneBlock(0.19, 0.03, 0.42), copper, 0, strap, 0));
  parts.trim.push(piece(new CylinderGeometry(0.016, 0.022, 0.05, 8), DEEP_TRIM_GOLD, 0, 1.245, 0));
  parts.trim.push(piece(wornStoneBlock(0.16, 0.022, 0.03), DEEP_TRIM_GOLD, 0, 1.25, 0));
  parts.trim.push(piece(new OctahedronGeometry(0.06, 0).scale(0.75, 1.2, 0.45), DEEP_TRIM_GOLD, 0, 1.285, 0));
  parts.trim.push(piece(new OctahedronGeometry(0.032, 0).scale(0.75, 1.2, 0.5), gem, 0, 1.285, 0.018));
  addRubble(parts.stone, stones, 0.62, 13);
  parts.portal = new ShapeGeometry(roundedRect(0.56, 0.9, 0.03)).translate(0, 0.47, 0);
  parts.portalLook = { core: "#ff8a2a", rim: gem };
}

function buildLuminaryGate(parts: GateParts, gem: string): void {
  const sand = ["#d9c9a3", "#cdbb92", "#e3d5b2", "#c4b48c"];
  const spring = 0.74;
  for (const side of [-1, 1]) {
    const x = side * 0.425;
    parts.stone.push(piece(wornStoneBlock(0.25, 0.06, 0.3), sand[3], x, 0.03, 0));
    for (let course = 0; course < 4; course += 1) {
      parts.stone.push(piece(wornStoneBlock(0.17, 0.165, 0.24), sand[course % 3], x, 0.06 + course * 0.17 + 0.0825, 0));
    }
    const buttress = side * 0.63;
    parts.stone.push(piece(wornStoneBlock(0.13, 0.08, 0.16), sand[3], buttress, 0.04, -0.02));
    parts.stone.push(piece(wornStoneBlock(0.09, 0.6, 0.11), sand[1], buttress, 0.38, -0.02));
    parts.stone.push(piece(new ConeGeometry(0.06, 0.2, 4).rotateY(Math.PI / 4), sand[2], buttress, 0.78, -0.02));
    parts.trim.push(piece(new SphereGeometry(0.022, 8, 6), DEEP_TRIM_GOLD, buttress, 0.9, -0.02));
    parts.trim.push(piece(wornStoneBlock(0.18, 0.02, 0.25), DEEP_TRIM_GOLD, x, spring - 0.01, 0));
  }
  const voussoirs = 9;
  for (let stone = 0; stone < voussoirs; stone += 1) {
    const start = (stone / voussoirs) * Math.PI + 0.012;
    const end = ((stone + 1) / voussoirs) * Math.PI - 0.012;
    const outer = stone === Math.floor(voussoirs / 2) ? 0.56 : 0.51;
    parts.stone.push(
      piece(extrudedFace(ringSector(0.34, outer, start, end), 0.24, 0.01), sand[stone % 3], 0, spring, 0),
    );
  }
  parts.stone.push(piece(extrudedFace(ringSector(0.51, 0.55, 0, Math.PI), 0.05, 0.008), sand[1], 0, spring, -0.11));
  const tympanum = archShape(0.34, spring);
  tympanum.holes.push(cuspedOpening(0.34, 0.7));
  parts.stone.push(piece(extrudedFace(tympanum, 0.06, 0.006).translate(0, 0, -0.06), sand[2]));
  const lining = cuspedOpening(0.34, 0.7);
  lining.holes.push(cuspedOpening(0.315, 0.7));
  parts.trim.push(piece(extrudedFace(lining, 0.02, 0.004).translate(0, 0, 0.04), gem));
  parts.trim.push(piece(new OctahedronGeometry(0.045, 0).scale(0.8, 1.3, 0.5), gem, 0, spring + 0.53, 0.13));
  addRubble(parts.stone, sand, 0.6, 17);
  parts.portal = new ShapeGeometry(cuspedOpening(0.34, 0.7), 12);
  parts.portalLook = { core: "#4fe6ff", rim: gem };
}

function buildHavocGate(parts: GateParts, gem: string): void {
  const obsidian = ["#26232b", "#312c36", "#1d1a21", "#3a3342"];
  const outline = [
    [0, 0.02],
    [0.36, 0.2],
    [0.36, 0.97],
    [0, 1.16],
    [-0.36, 0.97],
    [-0.36, 0.2],
  ];
  outline.forEach(([x, y], corner) => {
    const [nx, ny] = outline[(corner + 1) % outline.length];
    const length = Math.hypot(nx - x, ny - y) + 0.06;
    const slab = wornStoneBlock(length, 0.09, 0.14).rotateZ(Math.atan2(ny - y, nx - x));
    parts.stone.push(piece(slab, obsidian[corner % 4], (x + nx) / 2, (y + ny) / 2, 0));
  });
  const ember = pointedHexagon(0.29, 1.08, 0.1);
  ember.holes.push(pointedHexagon(0.27, 1.06, 0.12));
  parts.trim.push(piece(extrudedFace(ember, 0.02, 0.004).translate(0, 0, 0.05), "#ff3b2a"));
  for (const side of [-1, 1]) {
    addRidgedHorn(parts, side * 0.42, -0.06, 0.1, 1.28, side * 0.16, obsidian);
    addRidgedHorn(parts, side * 0.3, -0.15, 0.07, 0.82, side * 0.1, obsidian);
    for (let shard = 0; shard < 5; shard += 1) {
      const height = 0.12 + (shard % 3) * 0.06;
      const cone = new ConeGeometry(0.04 + (shard % 2) * 0.015, height, 5)
        .translate(0, height / 2, 0)
        .rotateZ(side * (0.2 + shard * 0.1))
        .rotateX((shard - 2) * 0.12);
      parts.stone.push(piece(cone, obsidian[shard % 4], side * (0.18 + shard * 0.07), 0, 0.12 - shard * 0.05));
    }
  }
  parts.trim.push(piece(new OctahedronGeometry(0.035, 0).scale(0.8, 1.4, 0.5), gem, 0, 1.2, 0.05));
  addRubble(parts.stone, obsidian, 0.55, 23);
  parts.portal = new ShapeGeometry(pointedHexagon(0.27, 1.06, 0.12));
  parts.portalLook = { core: "#62f26e", rim: gem };
}

function buildInsightGate(parts: GateParts, gem: string): void {
  const steel = ["#5d7590", "#4f6680", "#6b84a0"];
  const lilac = "#d9cfe8";
  const centre = 0.66;
  const segments = 12;
  for (let segment = 0; segment < segments; segment += 1) {
    const start = (segment / segments) * Math.PI * 2 + 0.02;
    const end = ((segment + 1) / segments) * Math.PI * 2 - 0.02;
    parts.trim.push(
      piece(extrudedFace(ringSector(0.37, 0.495, start, end), 0.1, 0.012), steel[segment % 3], 0, centre, 0),
    );
    const middle = (start + end) / 2;
    parts.trim.push(piece(rivet(0.014), "#8aa2bd", Math.cos(middle) * 0.47, centre + Math.sin(middle) * 0.47, 0.062));
    parts.trim.push(
      piece(
        wornStoneBlock(0.05, 0.012, 0.01).rotateZ(middle + Math.PI / 2),
        "#c9b8ff",
        Math.cos(middle) * 0.405,
        centre + Math.sin(middle) * 0.405,
        0.062,
      ),
    );
  }
  parts.trim.push(piece(new TorusGeometry(0.35, 0.022, 6, 64), "#8aa2bd", 0, centre, 0.035));
  const spikes: Array<[number, number, number]> = [
    [0, centre + 0.55, 0],
    [0, centre - 0.55, Math.PI],
    [0.55, centre, -Math.PI / 2],
    [-0.55, centre, Math.PI / 2],
  ];
  for (const [x, y, roll] of spikes) {
    parts.trim.push(piece(new OctahedronGeometry(0.075, 1).scale(0.7, 1.9, 0.55).rotateZ(roll), lilac, x, y, 0));
    const collar = new TorusGeometry(0.045, 0.012, 6, 16).rotateX(Math.PI / 2).rotateZ(roll);
    const inward = 0.11;
    parts.trim.push(piece(collar, DEEP_TRIM_GOLD, x - Math.sign(x) * inward, y - Math.sign(y - centre) * inward, 0));
  }
  parts.stone.push(piece(new CylinderGeometry(0.15, 0.19, 0.08, 6), "#3a4253", 0, 0.04, 0));
  for (const side of [-1, 1]) {
    parts.trim.push(
      piece(stoneBeam(new Vector3(side * 0.1, 0.07, 0), new Vector3(side * 0.34, 0.38, 0), 0.04), steel[1]),
    );
  }
  addRubble(parts.stone, ["#3a4253", "#465064", "#2f3646"], 0.5, 29);
  parts.portal = new CircleGeometry(0.36, 48).translate(0, centre, 0);
  parts.portalLook = { core: "#c79cff", rim: gem };
}

function addRidgedHorn(
  parts: GateParts,
  x: number,
  z: number,
  radius: number,
  height: number,
  lean: number,
  tones: readonly string[],
): void {
  parts.stone.push(piece(bentHorn(radius, height, lean, 6), tones[0], x, 0, z));
  for (const rise of [0.18, 0.36, 0.54]) {
    const ring = new TorusGeometry(radius * (1 - rise) + 0.006, 0.01, 5, 14).rotateX(Math.PI / 2);
    parts.stone.push(piece(ring, tones[3], x + lean * rise * rise, rise * height, z));
  }
}

function addRubble(stone: KitPart[], tones: readonly string[], reach: number, seed: number): void {
  const random = seededRandom(seed);
  for (let block = 0; block < 6; block += 1) {
    const side = block % 2 === 0 ? -1 : 1;
    const size = 0.045 + random() * 0.04;
    const chunk = wornStoneBlock(size * 1.3, size, size).rotateZ((random() - 0.5) * 0.5);
    const x = side * (0.18 + random() * (reach - 0.24));
    stone.push(piece(chunk, tones[block % tones.length], x, size * 0.4, 0.12 + random() * 0.14, random() * Math.PI));
  }
}

function rivet(radius: number): BufferGeometry {
  return new CylinderGeometry(radius, radius, 0.01, 6).rotateX(Math.PI / 2);
}

function ringSector(inner: number, outer: number, start: number, end: number): Shape {
  const shape = new Shape();
  shape.absarc(0, 0, outer, start, end, false);
  shape.absarc(0, 0, inner, end, start, true);
  return shape;
}

function portalPaint(portal: BufferGeometry, look: PortalLook): PortalPaint {
  portal.computeBoundingBox();
  const { min, max } = portal.boundingBox!;
  return {
    centre: new Vector2((min.x + max.x) / 2, (min.y + max.y) / 2),
    half: new Vector2((max.x - min.x) / 2, (max.y - min.y) / 2),
    core: new Color(look.core),
    edge: new Color(look.rim),
    look,
  };
}

function createPortalMaterial(): MeshStandardNodeMaterial {
  const centre = userData("deepGatePortal.centre", "vec2") as unknown as Node<"vec2">;
  const half = userData("deepGatePortal.half", "vec2") as unknown as Node<"vec2">;
  const material = new MeshStandardNodeMaterial({ ...FLAT_EFFECT, roughness: 1, metalness: 0 });
  material.name = "Gate portal";
  const offset = positionLocal.xy.sub(centre);
  const twist = mapAnimationTime.mul(0.7).add(offset.length().mul(4));
  const at = vec2(
    offset.x
      .mul(cos(twist))
      .sub(offset.y.mul(sin(twist)))
      .add(centre.x),
    offset.x
      .mul(sin(twist))
      .add(offset.y.mul(cos(twist)))
      .add(centre.y),
  );
  const rise = mapAnimationTime.mul(0.35);
  const flow = mx_fractal_noise_float(vec3(at.x.mul(3.2), at.y.mul(2.4).sub(rise), mapAnimationTime.mul(0.12)), 4)
    .mul(0.5)
    .add(0.5);
  const wisps = smoothstep(
    0.55,
    0.85,
    mx_noise_float(vec3(at.x.mul(6), at.y.mul(4).sub(rise.mul(2)), float(1.7)))
      .mul(0.5)
      .add(0.5),
  );
  const centred = offset.div(half).length();
  const rim = smoothstep(0.4, 1, centred);
  const shimmer = fract(at.y.mul(1.5).sub(mapAnimationTime.mul(0.25)))
    .mul(0.25)
    .add(0.85);
  const core = userData("deepGatePortal.core", "color") as unknown as Node<"color">;
  const edge = userData("deepGatePortal.edge", "color") as unknown as Node<"color">;
  const heart = float(1).sub(rim).mul(0.35);
  const glow = mix(core, edge, rim).mul(flow.mul(0.7).add(0.55).add(heart)).mul(shimmer).add(core.mul(wisps).mul(0.4));
  material.colorNode = vec3(0);
  material.emissiveNode = glow;
  material.opacityNode = flow.mul(0.12).add(0.86);
  return material;
}

function roundedRect(width: number, height: number, radius: number): Shape {
  const x = width / 2;
  const y = height / 2;
  const shape = new Shape();
  shape.moveTo(-x + radius, -y);
  shape.lineTo(x - radius, -y);
  shape.quadraticCurveTo(x, -y, x, -y + radius);
  shape.lineTo(x, y - radius);
  shape.quadraticCurveTo(x, y, x - radius, y);
  shape.lineTo(-x + radius, y);
  shape.quadraticCurveTo(-x, y, -x, y - radius);
  shape.lineTo(-x, -y + radius);
  shape.quadraticCurveTo(-x, -y, -x + radius, -y);
  return shape;
}

function archShape(halfWidth: number, springY: number): Shape {
  const shape = new Shape();
  shape.moveTo(-halfWidth, 0);
  shape.lineTo(halfWidth, 0);
  shape.lineTo(halfWidth, springY);
  shape.absarc(0, springY, halfWidth, 0, Math.PI, false);
  shape.lineTo(-halfWidth, 0);
  return shape;
}

function cuspedOpening(halfWidth: number, springY: number): Shape {
  const lobe = halfWidth * 0.42;
  const shape = new Shape();
  shape.moveTo(-halfWidth, 0.02);
  shape.lineTo(halfWidth, 0.02);
  shape.lineTo(halfWidth, springY);
  shape.absarc(halfWidth - lobe, springY, lobe, 0, Math.PI * 0.75, false);
  shape.absarc(0, springY + lobe * 1.25, halfWidth * 0.5, Math.PI * 0.05, Math.PI * 0.95, false);
  shape.absarc(-halfWidth + lobe, springY, lobe, Math.PI * 0.25, Math.PI, false);
  shape.lineTo(-halfWidth, 0.02);
  return shape;
}

function pointedHexagon(halfWidth: number, top: number, bottom: number): Shape {
  const shoulder = top - (top - bottom) * 0.2;
  const hip = bottom + (top - bottom) * 0.14;
  const shape = new Shape();
  shape.moveTo(0, bottom);
  shape.lineTo(halfWidth, hip);
  shape.lineTo(halfWidth, shoulder);
  shape.lineTo(0, top);
  shape.lineTo(-halfWidth, shoulder);
  shape.lineTo(-halfWidth, hip);
  shape.lineTo(0, bottom);
  return shape;
}

function extrudedFace(shape: Shape, depth: number, bevel: number): BufferGeometry {
  return new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 1,
    curveSegments: 12,
  }).translate(0, 0, -depth / 2);
}
