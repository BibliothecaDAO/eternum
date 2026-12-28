import { beastOfPetKind } from "@bibliothecadao/types";
import {
  Color,
  QuadraticBezierCurve3,
  TubeGeometry,
  Quaternion,
  CylinderGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  Vector3,
} from "three";
import { combineParts, piece, type KitPart } from "./realm-kit-primitives";
import type { VillagePet } from "../terrain/village-lanes";

type Species = ReturnType<typeof beastOfPetKind>["model"];
type Point = [number, number, number];
const ivory = "#fff2cd";
const dark = "#261939";

const coats = {
  cyclops: ["#cc8047", "#784031", "#f2ba6e"],
  hydra: ["#1a9988", "#135660", "#a6e386"],
  tarrasque: ["#ba6037", "#51304f", "#f2b34a"],
  wraith: ["#675ea1", "#493677", "#b6fff9"],
  banshee: ["#b5dfef", "#7397d8", "#f4fcff"],
  lich: ["#ffeec7", "#694487", "#d77aeb"],
  troll: ["#7ba056", "#476953", "#f6db85"],
  golem: ["#8b899c", "#514976", "#8affe2"],
  ettin: ["#6ba4ca", "#3c4f7d", "#f0bf78"],
  "dark-fey": ["#9855bb", "#462b79", "#ffb5ce"],
  kappa: ["#7abd45", "#266555", "#fff69a"],
  kitsune: ["#5f5488", "#ebc4ee", "#fff1f4"],
  wyvern: ["#d95038", "#932e2b", "#fdc466"],
  ammit: ["#55997c", "#d47c30", "#ffe99a"],
  minotaur: ["#8e483b", "#44242d", "#ffa968"],
  basilisk: ["#6cb645", "#c33b41", "#f9de52"],
} satisfies Record<Species, [string, string, string]>;

export function petGeometry(pet: VillagePet, distant: boolean) {
  const kind = beastOfPetKind(pet.kind).model;
  const [fur, mane, belly] = coats[kind];
  const gene = (index: number) => Number((pet.looks >> BigInt(index * 8)) & 255n) / 255;
  const coat = "#" + new Color(fur).offsetHSL((gene(0) - 0.5) * 0.18, 0, 0).getHexString();
  const parts: KitPart[] = [];
  const dragon = kind === "wyvern";
  const fox = kind === "kitsune";
  const spirit = kind === "banshee" || kind === "wraith";
  const crest = gene(3) > 0.75 ? "#ffec73" : mane;
  function oval(at: Point, radii: Point, tint: string, roll = 0, detail = 0) {
    const geometry = (
      distant && detail < 2 ? new OctahedronGeometry(1) : new IcosahedronGeometry(1, distant ? 0 : detail)
    )
      .scale(...radii)
      .rotateZ(roll);
    parts.push(piece(geometry, tint, ...at));
  }
  function taper(start: Point, end: Point, foot: number, tip: number, tint: string) {
    const a = new Vector3(...start);
    const b = new Vector3(...end);
    const geometry = new CylinderGeometry(tip, foot, a.distanceTo(b), distant ? 4 : 7);
    geometry.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), b.clone().sub(a).normalize()));
    const middle = a.lerp(b, 0.5);
    parts.push(piece(geometry, tint, middle.x, middle.y, middle.z));
  }
  function eye(x: number, y: number, z: number, r: number) {
    oval([x, y, z], [r, r * 1.1, r * 0.52], dark, 0, 1);
    if (distant) return;
    oval([x, y - r * 0.42, z + r * 0.42], [r * 0.58, r * 0.43, r * 0.12], fox ? "#999bfa" : "#f3a342");
    oval([x - r * 0.28, y + r * 0.35, z + r * 0.45], [r * 0.29, r * 0.29, r * 0.16], "#ffffff");
  }

  function head(x: number, y: number, scale: number) {
    oval([x, y, 0.04], [0.43 * scale, 0.37 * scale, 0.36 * scale], coat, 0, 2);
    if (kind === "cyclops") return;
    for (const side of [-1, 1]) eye(x + side * 0.19 * scale, y + 0.04 * scale, 0.04 + 0.31 * scale, 0.087 * scale);
  }
  oval([0, 0.28, -0.05], [0.32, 0.31, 0.31], coat, 0, 1);
  oval([0, 0.25, 0.15], [0.22, 0.23, 0.15], belly, 0, 1);
  if (kind === "ettin") {
    head(-0.25, 0.65, 0.68);
    head(0.25, 0.73, 0.68);
  } else head(0, 0.63, 1);
  if (gene(1) > 0.33 && kind !== "ettin") {
    const stripe = gene(1) > 0.66;
    oval([0, 0.91, 0.24], [stripe ? 0.065 : 0.11, stripe ? 0.13 : 0.06, 0.05], crest);
  }
  if (gene(3) > 0.75) oval([0, 0.28, 0.31], [0.055, 0.075, 0.03], crest);
  for (const s of [-1, 1]) {
    if (!spirit) oval([s * 0.2, 0.1, 0.1], [0.14, 0.12, 0.2], coat, 0, 1);
    oval([s * 0.25, 0.25, 0.13], [0.1, 0.15, 0.12], coat, s * 0.45, 1);
    if (fox) {
      taper([s * 0.23, 0.84, 0.02], [s * 0.43, 1.22, 0], 0.19, 0.018, dark);
      taper([s * 0.25, 0.9, 0.16], [s * 0.4, 1.15, 0.06], 0.105, 0.003, "#f99eaf");
      oval([s * 0.28, 0.51, 0.18], [0.21, 0.1, 0.13], belly, s * 0.35);
    } else if (dragon || kind === "cyclops" || kind === "minotaur") {
      const curve = new QuadraticBezierCurve3(
        new Vector3(s * 0.28, 0.77, 0.02),
        new Vector3(s * (dragon ? 0.57 : 0.65), 0.88, -0.04),
        new Vector3(s * (dragon ? 0.59 : 0.41), 1.14, -0.12),
      );
      const horn = new TubeGeometry(curve, distant ? 3 : 8, 0.13, distant ? 4 : 8);
      const points = horn.getAttribute("position");
      const point = new Vector3();
      for (let j = 0; j < points.count; j++) {
        const t = horn.getAttribute("uv").getX(j);
        point.fromBufferAttribute(points, j).lerp(curve.getPointAt(t), t * t);
        points.setXYZ(j, point.x, point.y, point.z);
      }
      horn.computeVertexNormals();
      parts.push(piece(horn, kind === "cyclops" ? "#794127" : ivory));
    }
    if (dragon) {
      oval([s * 0.42, 0.38, -0.13], [0.26, 0.14, 0.06], mane, s * 0.92);
      taper([s * 0.25, 0.28, -0.12], [s * 0.6, 0.67, -0.12], 0.05, 0.01, coat);
      oval([s * 0.09, 0.55, 0.5], [0.023, 0.03, 0.015], mane);
    }

    if (kind === "cyclops" || kind === "troll") taper([s * 0.13, 0.41, 0.36], [s * 0.14, 0.51, 0.41], 0.04, 0, ivory);
    if (kind === "hydra") {
      taper([s * 0.19, 0.22, -0.13], [s * 0.52, 0.84, -0.12], 0.1, 0.08, mane);
      head(s * 0.51, 0.88, 0.43);
    }
    if (kind === "troll" || kind === "dark-fey") taper([s * 0.31, 0.66, 0], [s * 0.63, 0.9, 0], 0.14, 0.01, coat);
    if (kind === "dark-fey") {
      oval([s * 0.45, 0.55, -0.24], [0.18, 0.48, 0.07], belly, -s * 0.55);
      oval([s * 0.45, 0.25, -0.24], [0.24, 0.14, 0.06], mane, s * 0.55);
    }
    if (kind === "golem") oval([s * 0.38, 0.35, 0], [0.18, 0.22, 0.21], mane);
    if (kind === "banshee") oval([s * 0.36, 0.61, 0], [0.14, 0.48, 0.21], mane, s * 0.25);
    if (kind === "wraith") taper([s * 0.15, 0.17, 0], [s * 0.32, 0.06, -0.45], 0.14, 0, belly);
    if (kind === "ammit") oval([s * 0.38, 0.69, 0], [0.15, 0.33, 0.21], mane, s * 0.3);
    if (kind === "ettin") taper([s * 0.4, 0.83, 0], [s * 0.54, 1.05, 0], 0.08, 0, ivory);
    if (kind === "tarrasque")
      for (let i = 0; i < 3; i++)
        taper([s * 0.25, 0.89 - i * 0.2, -0.19], [s * 0.49, 1.13 - i * 0.25, -0.38], 0.14, 0, ivory);
  }
  if (fox) {
    for (let i = -2; i <= 2; i++) {
      const a = i * 0.63;
      const x = Math.sin(a),
        y = Math.cos(a);
      oval([x * 0.54, 0.26 + y * 0.47, -0.4], [0.18, 0.39, 0.21], mane, -a, 1);
      oval([x * 0.81, 0.26 + y * 0.78, -0.4], [0.155, 0.19, 0.16], "#ffa159", -a, 1);
      taper([x * 0.83, 0.26 + y * 0.8, -0.4], [x * 1.1 + 0.07, 0.26 + y * 1.05, -0.35], 0.15, 0, "#ff703d");
      oval([x * 0.84, 0.26 + y * 0.8, -0.27], [0.075, 0.14, 0.06], "#fff4aa", -a);
    }
    oval([0, 0.54, 0.33], [0.18, 0.1, 0.14], belly, 0, 1);
    oval([0, 0.58, 0.46], [0.055, 0.035, 0.04], dark);
    oval([0, 0.83, 0.35], [0.04, 0.075, 0.015], mane);
  } else if (dragon) {
    oval([0, 0.51, 0.33], [0.23, 0.14, 0.19], coat, 0, 1);
    oval([0, 0.43, 0.32], [0.2, 0.09, 0.18], belly, 0, 1);
    for (let i = 0; i < 3; i++)
      taper([0, 0.95 - i * 0.07, 0.1 - i * 0.15], [0, 1.1 - i * 0.09, -0.01 - i * 0.15], 0.08, 0.005, mane);
    taper([0, 0.22, -0.17], [0.48, 0.14, -0.46], 0.16, 0.025, coat);
  } else if (kind === "cyclops") {
    oval([0, 0.71, 0.33], [0.21, 0.21, 0.1], ivory, 0, 1);
    eye(0, 0.7, 0.405, 0.15);
    oval([0, 0.51, 0.36], [0.085, 0.05, 0.05], mane);
    oval([0, 0.44, 0.36], [0.07, 0.025, 0.02], dark);
    for (let i = -1; i <= 1; i++) oval([i * 0.09, 0.97, 0.01], [0.08, 0.11, 0.09], mane, i * 0.3);
  }

  if (kind === "ammit" || kind === "minotaur" || kind === "troll") {
    oval([0, 0.5, 0.35], [0.22, 0.12, kind === "ammit" ? 0.3 : 0.16], belly, 0, 1);
    for (const side of [-1, 1]) oval([side * 0.08, 0.55, kind === "ammit" ? 0.61 : 0.48], [0.03, 0.03, 0.02], dark);
  }
  if (kind === "basilisk" || kind === "kappa") {
    oval([0, 0.54, 0.37], [0.14, 0.06, 0.15], "#ffad38");
    if (kind === "kappa") {
      taper([0, 0.92, 0], [0, 1, 0], 0.2, 0.26, mane);
      taper([0, 1, 0], [0, 1.02, 0], 0.2, 0.2, "#77dbe6");
      oval([0, 0.29, -0.29], [0.32, 0.3, 0.18], mane);
    } else {
      for (let i = -1; i <= 1; i++) oval([0, 1, i * 0.14], [0.08, 0.18 - Math.abs(i) * 0.05, 0.1], mane);
      taper([0, 0.17, -0.13], [0.55, 0.32, -0.35], 0.18, 0, coat);
    }
  }
  if (kind === "lich") {
    taper([0, 0.89, 0], [0, 1, 0], 0.21, 0.23, "#efa839");
    for (let i = -1; i <= 1; i++) taper([i * 0.16, 0.98, 0.07], [i * 0.23, 1.17, 0.06], 0.08, 0, "#ffcf42");
  }
  if (kind === "wraith") taper([0, 0.78, -0.05], [0.21, 1.17, -0.08], 0.39, 0.04, mane);
  if (kind === "golem") oval([0, 0.85, 0.32], [0.08, 0.12, 0.04], belly);
  const size = 0.85 + 0.3 * gene(2);
  return combineParts(parts).scale(size, size, size);
}
