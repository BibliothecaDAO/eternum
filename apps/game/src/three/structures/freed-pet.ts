import { nextFrameOrTimeout } from "@/utils/frame-or-timeout";
import { beastOfPetKind } from "@bibliothecadao/types";
import {
  Color,
  BoxGeometry,
  TorusGeometry,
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
  hydra: ["#87afcf", "#324e84", "#d7f1ff"],
  tarrasque: ["#684180", "#3c2359", "#f2a943"],
  wraith: ["#272138", "#53466a", "#ffc24e"],
  banshee: ["#83badb", "#e5d6e5", "#cbfaff"],
  lich: ["#eed8b9", "#642782", "#f57aff"],
  troll: ["#c38443", "#744120", "#f6d18b"],
  golem: ["#4a7fb3", "#2b466e", "#6efbff"],
  ettin: ["#a157ab", "#5b3376", "#f1a4d5"],
  "dark-fey": ["#bb81dd", "#6852b8", "#83f3ff"],
  kappa: ["#338f97", "#174c6b", "#ffd36a"],
  kitsune: ["#5f5488", "#ebc4ee", "#fff1f4"],
  wyvern: ["#d95038", "#932e2b", "#fdc466"],
  ammit: ["#68afc6", "#285181", "#ffe29a"],
  minotaur: ["#a4569a", "#793252", "#f3a968"],
  basilisk: ["#c89454", "#67347b", "#ffe0a1"],
} satisfies Record<Species, [string, string, string]>;

function appearance(pet: VillagePet) {
  const kind = beastOfPetKind(pet.kind).model;
  const gene = (index: number) => Number((pet.looks >> BigInt(index * 8)) & 255n) / 255;
  const coat = "#" + new Color(coats[kind][0]).offsetHSL((gene(0) - 0.5) * 0.18, 0, 0).getHexString();
  const mark = kind === "ettin" || kind === "hydra" || gene(1) <= 0.33 ? "plain" : gene(1) > 0.66 ? "stripe" : "spot";
  const gold = gene(3) > 0.75;
  return { kind, coat, mark, gold, size: 0.85 + 0.3 * gene(2) };
}

type Appearance = ReturnType<typeof appearance>;

export function petGeometry(pet: VillagePet, distant: boolean) {
  const look = appearance(pet);
  return combineParts(petParts(look, distant)).scale(look.size, look.size, look.size);
}

function distantBody(look: Appearance) {
  const parts = petParts(look, true);
  const body = combineParts(parts);
  const indices = body.index!;
  const colors = body.getAttribute("color");
  const tint = new Color();
  const lightness = (color: Color) => color.getHSL({ h: 0, s: 0, l: 0 }).l;
  const base = lightness(new Color(look.coat));
  const coat = new Map<number, number>();
  let start = 0;
  for (const part of parts) {
    const end = start + (part.geometry.index?.count ?? part.geometry.getAttribute("position").count);
    if (part.color === look.coat) {
      for (let i = start; i < end; i++) {
        const vertex = indices.getX(i);
        if (!coat.has(vertex)) coat.set(vertex, lightness(tint.fromBufferAttribute(colors, vertex)) - base);
      }
    }
    start = end;
  }
  return { body, coat, color: look.coat };
}

export class DistantPets {
  private bodies = new Map<string, ReturnType<typeof distantBody>>();

  private key(look: Appearance) {
    return [look.kind, look.mark, look.gold].join(":");
  }

  async prepare(pets: VillagePet[]) {
    const bodies = this.bodies;
    for (const pet of pets) {
      const look = appearance(pet);
      if (bodies.has(this.key(look))) continue;
      await nextFrameOrTimeout();
      if (bodies !== this.bodies) return;
      this.body(look);
    }
  }

  private body(look: Appearance) {
    const key = this.key(look);
    let source = this.bodies.get(key);
    if (!source) {
      source = distantBody(look);
      this.bodies.set(key, source);
    }
    return source;
  }

  copy(pet: VillagePet) {
    const look = appearance(pet);
    const source = this.body(look);
    const shape = source.body.clone();
    if (look.coat !== source.color) {
      const colors = shape.getAttribute("color");
      const tint = new Color(look.coat);
      const { h, s, l } = tint.getHSL({ h: 0, s: 0, l: 0 });
      for (const [vertex, wear] of source.coat) {
        tint.setHSL(h, s, l + wear);
        colors.setXYZ(vertex, tint.r, tint.g, tint.b);
      }
    }
    return shape.scale(look.size, look.size, look.size);
  }

  dispose() {
    for (const { body } of this.bodies.values()) body.dispose();
    this.bodies = new Map();
  }
}

function petParts({ kind, coat, mark, gold }: Appearance, distant: boolean) {
  const [, mane, belly] = coats[kind];
  const parts: KitPart[] = [];
  const dragon = kind === "wyvern";
  const fox = kind === "kitsune";
  const spirit = kind === "banshee" || kind === "wraith";
  const crest = gold ? "#ffec73" : mane;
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

  function bend(a: Point, mid: Point, end: Point, radius: number, tint: string, pointed = false) {
    const curve = new QuadraticBezierCurve3(new Vector3(...a), new Vector3(...mid), new Vector3(...end));
    const tube = new TubeGeometry(curve, distant ? 3 : 8, radius, distant ? 4 : 8);
    if (pointed) {
      const points = tube.getAttribute("position");
      const point = new Vector3();
      for (let j = 0; j < points.count; j++) {
        const t = tube.getAttribute("uv").getX(j);
        point.fromBufferAttribute(points, j).lerp(curve.getPointAt(t), t * t);
        points.setXYZ(j, point.x, point.y, point.z);
      }
      tube.computeVertexNormals();
    }
    parts.push(piece(tube, tint));
  }
  function block(at: Point, size: Point, tint: string, roll = 0) {
    parts.push(piece(new BoxGeometry(...size).rotateZ(roll), tint, ...at));
  }
  function eye(x: number, y: number, z: number, r: number, closed = false) {
    const glow = kind === "lich" || kind === "wraith";
    if (closed && !distant) {
      bend([x - r, y, z], [x, y - r, z + r * 0.5], [x + r, y, z], r * 0.2, dark);
      return;
    }
    oval([x, y, z], [r, r * 1.1, r * 0.52], glow ? belly : dark, 0, 1);
    if (distant) return;
    oval([x, y - r * 0.42, z + r * 0.42], [r * 0.58, r * 0.43, r * 0.12], glow ? ivory : fox ? "#999bfa" : "#f3a342");
    oval([x - r * 0.28, y + r * 0.35, z + r * 0.45], [r * 0.29, r * 0.29, r * 0.16], "#ffffff");
  }
  function smile(x: number, y: number, z: number, w: number, lift = 0, ink = dark) {
    if (distant) return;
    bend([x - w, y, z - 0.01], [x, y - w * 0.86, z + 0.02], [x + w, y + lift, z - 0.01], w * 0.17, ink);
  }
  function head(x: number, y: number, scale: number) {
    const stone = kind === "golem";
    if (stone) block([0, y, 0.04], [0.69, 0.52, 0.61], coat);
    else oval([x, y, 0.04], [0.43 * scale, 0.37 * scale, 0.36 * scale], coat, 0, 2);
    if (kind === "cyclops") return;
    const sleepy = kind === "banshee" || (kind === "ettin" && x > 0);
    for (const side of [-1, 1]) {
      const wink = side === 1 && (kind === "dark-fey" || kind === "troll" || (kind === "hydra" && x < 0));
      eye(x + side * 0.19 * scale, y + 0.04 * scale, 0.04 + 0.31 * scale, 0.087 * scale, sleepy || wink);
    }
    const lip = y - 0.09 * scale,
      z = 0.04 + 0.36 * scale;
    if (kind === "banshee" || kind === "lich" || (kind === "ettin" && x > 0))
      oval([x, lip, z], [0.042 * scale, 0.055 * scale, 0.018], dark, 0, 1);
    if (
      (kind === "ettin" && x < 0) ||
      kind === "hydra" ||
      kind === "dark-fey" ||
      kind === "tarrasque" ||
      stone ||
      kind === "basilisk" ||
      kind === "wraith"
    )
      smile(
        x,
        lip,
        z,
        0.09 * scale,
        kind === "dark-fey" || kind === "basilisk" ? 0.04 : 0,
        kind === "wraith" ? ivory : dark,
      );
    if (kind === "hydra") {
      for (const side of [-1, 1])
        bend(
          [x + side * 0.21 * scale, y + 0.21 * scale, -0.01],
          [x + side * 0.44 * scale, y + 0.39 * scale, -0.08],
          [x + side * 0.35 * scale, y + 0.53 * scale, -0.16],
          0.085 * scale,
          belly,
          true,
        );
    }
  }
  const snake = kind === "basilisk",
    stone = kind === "golem";
  if (snake) {
    bend([0, 0.56, 0], [0, 0.03, -0.02], [-0.31, 0.16, 0], 0.155, coat);
    oval([-0.21, 0.16, -0.07], [0.26, 0.158, 0.18], coat, 0, 1);
    bend([-0.31, 0.16, 0], [-0.94, 0.16, -0.35], [0.34, 0.16, -0.48], 0.155, coat);
    bend([0.34, 0.16, -0.48], [0.93, 0.11, -0.56], [0.67, 0.56, -0.36], 0.15, coat, true);
    for (let i = 0; i < 4; i++) oval([0, 0.19 + i * 0.073, 0.12], [0.139, 0.057, 0.06], belly, 0, 1);
  } else if (stone) {
    block([0, 0.26, 0], [0.5, 0.38, 0.47], mane);
    block([0, 0.23, 0.24], [0.15, 0.15, 0.04], belly, Math.PI / 4);
  } else {
    oval([0, 0.28, -0.05], [0.32, 0.31, 0.31], kind === "lich" ? mane : coat, 0, 1);
    oval([0, 0.25, 0.15], [0.22, 0.23, 0.15], kind === "wraith" || kind === "lich" ? mane : belly, 0, 1);
  }
  if (kind === "ettin") {
    head(-0.25, 0.65, 0.68);
    head(0.25, 0.73, 0.68);
  } else if (kind === "hydra") {
    for (const side of [-1, 0, 1]) {
      const x = side * 0.55,
        y = side === 0 ? 1.06 : 0.73 + side * 0.055;
      bend([side * 0.12, 0.24, -0.05], [side * 0.57, 0.25, -0.12], [x, y, 0.02], 0.105, coat);
      head(x, y, side === 0 ? 0.76 : 0.61);
    }
  } else head(0, 0.63, 1);
  if (mark !== "plain") {
    const stripe = mark === "stripe";
    oval([stone ? -0.34 : -0.41, 0.64, -0.02], [0.04, stripe ? 0.13 : 0.065, stripe ? 0.055 : 0.1], crest);
  }
  if (gold) oval([0, 0.28, 0.31], [0.055, 0.075, 0.03], crest);
  for (const s of [-1, 1]) {
    if (stone) {
      block([s * 0.165, 0.09, 0.04], [0.26, 0.17, 0.37], coat);
      block([s * 0.39, 0.3, 0.05], [0.25, 0.33, 0.31], coat, s * 0.22);
      block([s * 0.42, 0.36, 0.05], [0.27, 0.05, 0.33], mane, s * 0.22);
    } else if (!snake) {
      if (!spirit && kind !== "lich") oval([s * 0.2, 0.1, 0.1], [0.14, 0.12, 0.2], coat, 0, 1);
      oval([s * 0.25, 0.25, 0.13], [0.1, 0.15, 0.12], coat, s * 0.45, 1);
    }
    if (fox) {
      taper([s * 0.23, 0.84, 0.02], [s * 0.43, 1.22, 0], 0.19, 0.018, dark);
      taper([s * 0.25, 0.9, 0.16], [s * 0.4, 1.15, 0.06], 0.105, 0.003, "#f99eaf");
      oval([s * 0.28, 0.51, 0.18], [0.21, 0.1, 0.13], belly, s * 0.35);
    } else if (dragon || kind === "cyclops" || kind === "minotaur") {
      bend(
        [s * 0.28, 0.77, 0.02],
        [s * (dragon ? 0.57 : 0.65), 0.88, -0.04],
        [s * (dragon ? 0.59 : 0.41), 1.14, -0.12],
        0.13,
        kind === "cyclops" || kind === "minotaur" ? "#a35728" : ivory,
        true,
      );
    }
    if (dragon) {
      oval([s * 0.42, 0.38, -0.13], [0.26, 0.14, 0.06], mane, s * 0.92);
      taper([s * 0.25, 0.28, -0.12], [s * 0.6, 0.67, -0.12], 0.05, 0.01, coat);
      oval([s * 0.09, 0.55, 0.5], [0.023, 0.03, 0.015], mane);
    }

    if (kind === "cyclops" || kind === "troll") taper([s * 0.13, 0.41, 0.36], [s * 0.14, 0.51, 0.41], 0.04, 0, ivory);
    if (kind === "troll" || kind === "dark-fey") taper([s * 0.31, 0.66, 0], [s * 0.63, 0.9, 0], 0.14, 0.01, coat);
    if (kind === "dark-fey") {
      oval([s * 0.45, 0.55, -0.24], [0.18, 0.48, 0.07], belly, -s * 0.55);
      oval([s * 0.45, 0.25, -0.24], [0.24, 0.14, 0.06], mane, s * 0.55);
    }

    if (kind === "banshee") {
      for (let i = 0; i < 3; i++)
        bend(
          [s * (0.05 + i * 0.08), 0.94, 0.12 - i * 0.1],
          [s * (0.6 + i * 0.07), 0.88 - i * 0.15, 0],
          [s * (0.38 + i * 0.17), 0.12 + i * 0.22, -0.32],
          0.137,
          mane,
          true,
        );
      bend([0, 0.25, 0], [s * 0.25, 0.13, -0.08], [s * 0.34, 0.15, -0.32], 0.14, coat, true);
    }
    if (kind === "ammit") {
      for (let i = 0; i < 4; i++)
        bend(
          [s * 0.28, 0.79 - i * 0.1, 0],
          [s * (0.57 - i * 0.04), 0.74 - i * 0.13, 0],
          [s * (0.48 - i * 0.07), 0.42 - i * 0.12, 0.14],
          0.115,
          mane,
          true,
        );
      bend([s * 0.23, 0.86, 0], [s * 0.53, 1.31, -0.04], [s * 0.54, 0.81, -0.1], 0.113, ivory, true);
    }
    if (kind === "ettin") taper([s * 0.4, 0.83, 0], [s * 0.54, 1.05, 0], 0.08, 0, ivory);
    if (kind === "tarrasque") {
      for (let i = 0; i < 4; i++) {
        const at: Point = [s * (0.23 + i * 0.067), 0.96 - i * 0.18, -0.21];
        oval(at, [0.15, 0.32, 0.16], "#bf64ff", -s * 0.8);
        oval([at[0], at[1], -0.17], [0.144, 0.3, 0.163], mane, -s * 0.8);
      }
      bend([s * 0.19, 0.86, 0.13], [s * 0.27, 1.04, 0.09], [s * 0.31, 1.19, -0.05], 0.085, belly, true);
    }
    if (kind === "lich") {
      bend([0, 0.24, 0.2], [s * 0.47, 0.27, 0.2], [s * 0.54, 0.68, -0.02], 0.16, mane, true);
      bend([0, 0.23, 0.35], [s * 0.47, 0.26, 0.35], [s * 0.54, 0.68, -0.02], 0.028, "#ffb643", true);
    }
    if (kind === "wraith") bend([0, 0.99, 0.19], [s * 0.72, 0.86, 0.24], [s * 0.29, 0.22, 0.15], 0.1, mane);
    if (kind === "minotaur") oval([s * 0.39, 0.67, 0], [0.16, 0.08, 0.09], coat, s * 0.3, 1);
    if (kind === "troll" || kind === "ettin") oval([s * 0.18, 0.56, 0.34], [0.055, 0.026, 0.018], "#eb897b");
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

  if (fox) smile(0, 0.535, 0.473, 0.058);
  if (dragon) smile(0, 0.48, 0.52, 0.128, 0.026);
  if (kind === "ammit") {
    oval([0, 0.49, 0.42], [0.24, 0.125, 0.31], coat, 0, 2);
    oval([0, 0.41, 0.42], [0.225, 0.097, 0.3], belly, 0, 1);
    for (const side of [-1, 1]) {
      oval([side * 0.09, 0.56, 0.66], [0.039, 0.025, 0.05], mane);
      taper([side * 0.14, 0.47, 0.63], [side * 0.14, 0.38, 0.64], 0.042, 0, ivory);
    }
    smile(0, 0.48, 0.735, 0.103);
  }
  if (kind === "minotaur" || kind === "troll") {
    oval([0, 0.5, 0.35], [0.22, 0.12, 0.16], belly, 0, 2);
    for (const side of [-1, 1]) oval([side * 0.08, 0.55, 0.48], [0.03, 0.03, 0.02], dark);
    smile(0, 0.47, 0.506, 0.09, kind === "troll" ? 0.04 : 0);
    if (kind === "minotaur")
      parts.push(piece(new TorusGeometry(0.081, 0.021, distant ? 3 : 7, distant ? 8 : 20), "#ffa419", 0, 0.48, 0.535));
  }
  if (kind === "kappa") {
    oval([0, 0.54, 0.37], [0.14, 0.06, 0.15], belly, 0, 1);
    smile(0, 0.54, 0.521, 0.068);
    taper([0, 0.92, 0], [0, 1, 0], 0.2, 0.26, mane);
    taper([0, 1, 0], [0, 1.02, 0], 0.2, 0.2, "#77dbe6");
    oval([0, 0.29, -0.29], [0.32, 0.3, 0.18], mane);
    for (const side of [-1, 1])
      for (let i = 0; i < 3; i++)
        oval([side * (0.14 + i * 0.085), 0.93 - i * 0.065, 0.12], [0.105, 0.16, 0.1], mane, -side * 0.65, 1);
  }
  if (snake) {
    for (let i = 0; i < 4; i++)
      bend(
        [0, 0.93 - i * 0.065, 0.13 - i * 0.118],
        [0, 1.16 - i * 0.06, 0.1 - i * 0.15],
        [0, 1.22 - i * 0.08, -0.08 - i * 0.15],
        0.105,
        mane,
        true,
      );
    for (let i = 0; i < 5; i++) taper([i * 0.22 - 0.42, 0.22, -0.35], [i * 0.25 - 0.45, 0.46, -0.44], 0.086, 0, mane);
    bend([0, 0.51, 0.4], [0, 0.45, 0.46], [0.065, 0.43, 0.5], 0.019, "#fb5164", true);
  }
  if (kind === "lich") {
    taper([0, 0.89, 0], [0, 1, 0], 0.21, 0.23, "#efa839");
    for (let i = -1; i <= 1; i++) taper([i * 0.16, 0.98, 0.07], [i * 0.23, 1.17, 0.06], 0.08, 0, "#ffcf42");
  }

  if (kind === "wraith") {
    oval([0, 0.65, -0.09], [0.54, 0.48, 0.41], mane, 0, 2);
    bend([0, 0.9, -0.12], [0.02, 1.36, -0.21], [0.46, 1.09, -0.23], 0.225, mane, true);
  }
  if (stone) {
    block([0, 0.792, 0.352], [0.12, 0.12, 0.026], belly, Math.PI / 4);
    block([0, 0.792, 0.37], [0.057, 0.057, 0.02], mane, Math.PI / 4);
    block([0, 0.698, 0.352], [0.03, 0.104, 0.026], belly);
  }
  return parts;
}
