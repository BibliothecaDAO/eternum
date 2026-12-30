import { BoxGeometry, CylinderGeometry, OctahedronGeometry, SphereGeometry, TetrahedronGeometry } from "three";
import { appearance } from "../utils/appearance";
import { combineParts, piece, type KitPart } from "./realm-kit-primitives";

const leather = "#603424",
  straw = "#f5b247",
  linen = "#ffe2a1",
  ink = "#2b1921";
type Person = ReturnType<typeof appearance>;

export function villager(realm: number, index: number, close: boolean, pullingCart = false) {
  const person = appearance(realm, index);
  const parts: KitPart[] = [];
  if (close) {
    dress(parts, person);
    head(parts, person, 1.54);
    arms(parts, person, pullingCart);
  } else distant(parts, person);
  const width = person.build * 0.18;
  for (const part of parts) part.geometry.scale(width, 0.18 * person.height, width).translate(0, 0.006, 0);
  return combineParts(parts);
}

function distant(parts: KitPart[], p: Person) {
  const y = 1;
  const long = p.outfit === "skirt" || p.outfit === "dress";
  const hem = long ? 0.65 : 0.21;
  const hair = p.cut === "scarf" ? straw : p.cut === "bald" ? p.skin : p.hair;
  parts.push(
    piece(new CylinderGeometry(0.21, long ? 0.35 : 0.26, 0.44 + hem, 6, 1, true), p.coat, 0, y + (0.44 - hem) / 2),
    piece(new OctahedronGeometry(0.21).scale(0.89, 1, 1), p.skin, 0, y + 0.61, 0.03),
    piece(new TetrahedronGeometry(0.235).scale(1.13, p.cut === "long" ? 1.25 : 0.84, 1), hair, 0, y + 0.72, -0.04),
  );
  for (const side of [-1, 1]) {
    parts.push(
      piece(new TetrahedronGeometry(0.17).scale(0.87, y * 4.85, 1), leather, side * 0.12, y * 0.49, 0),
      piece(new TetrahedronGeometry(0.17).scale(0.73, 2, 0.81), p.coat, side * 0.229, y + 0.186, 0.034),
    );
  }
}

function oval(
  parts: KitPart[],
  color: string,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  tilt = 0,
) {
  parts.push(piece(new SphereGeometry(1, 6, 4).scale(w, h, d).rotateZ(tilt), color, x, y, z));
}

function band(
  parts: KitPart[],
  color: string,
  y: number,
  h: number,
  top: number,
  bottom = top,
  x = 0,
  z = 0,
  tilt = 0,
) {
  parts.push(piece(new CylinderGeometry(top, bottom, h, 7).rotateZ(tilt), color, x, y, z));
}

function dress(parts: KitPart[], p: Person) {
  const y = 1;
  const long = p.outfit === "skirt" || p.outfit === "dress";
  const apron = p.outfit === "apron";
  const belt = p.build > 1.1 ? 0.246 : 0.217;
  const hem = long ? 0.633 : p.outfit === "trousers" ? 0.11 : 0.222;
  const flare = long ? 0.37 : 0.25;
  const color = p.outfit === "skirt" ? "#962f45" : p.coat;
  oval(parts, p.coat, 0, y + 0.18, 0, belt + 0.015, 0.266, belt - 0.023);
  band(parts, color, y - hem / 2, hem + 0.04, belt, flare);
  band(parts, linen, y - hem, 0.03, flare, flare + 0.006);
  band(parts, leather, y + 0.018, 0.062, belt + 0.013);
  band(parts, linen, y + 0.414, 0.063, 0.112, 0.145);
  if (apron) {
    parts.push(piece(new BoxGeometry(0.259, 0.344, 0.043), linen, 0, y + 0.179, belt));
    parts.push(piece(new CylinderGeometry(0.27, 0.336, 0.487, 6, 1, true, -0.93, 1.86), linen, 0, y - 0.198, 0.013));
  } else {
    parts.push(piece(new BoxGeometry(0.074, 0.05, 0.024), straw, 0, y + 0.016, belt + 0.018));
    parts.push(piece(new BoxGeometry(0.047, 0.422, 0.046).rotateZ(0.805), leather, -0.01, y + 0.193, belt - 0.009));
  }
  for (const side of [-1, 1]) {
    const x = side * 0.12;
    band(parts, "#524048", 0.625, 0.726, 0.106, 0.078, x);
    band(parts, leather, 0.255, 0.327, 0.105, 0.076, x);
    oval(parts, leather, x, 0.085, 0.048, 0.092, 0.085, 0.155);
  }
}

function head(parts: KitPart[], { skin, hair, cut }: Person, y: number) {
  const cap = cut === "scarf" ? straw : hair;
  oval(parts, skin, 0, y + 0.075, 0.021, 0.17, 0.205, 0.168);
  if (cut !== "bald") {
    oval(parts, cap, 0, y + 0.182, -0.034, 0.186, 0.137, 0.183);
    oval(parts, cap, 0, y + 0.074, -0.077, 0.179, 0.172, 0.12);
    oval(parts, cap, -0.04, y + 0.213, 0.084, 0.144, 0.062, 0.088, 0.21);
  }
  for (const side of [-1, 1]) {
    oval(parts, skin, 0.156 * side, y + 0.065, 0.018, 0.036, 0.048, 0.03);
    oval(parts, ink, 0.061 * side, y + 0.087, 0.179, 0.015, 0.017, 0.013);
    parts.push(piece(new BoxGeometry(0.048, 0.009, 0.014).rotateZ(-0.125 * side), hair, side * 0.06, y + 0.128, 0.17));
    parts.push(
      piece(new BoxGeometry(0.034, 0.009, 0.011).rotateZ(0.23 * side), "#763827", side * 0.015, y + 0.021, 0.18),
    );
  }
  switch (cut) {
    case "bun":
      oval(parts, hair, 0.018, y + 0.304, -0.065, 0.128, 0.123, 0.114);
      break;
    case "long":
      oval(parts, hair, 0, y - 0.078, -0.12, 0.182, 0.316, 0.101);
      for (const side of [-1, 1]) oval(parts, hair, 0.141 * side, y - 0.034, 0.049, 0.063, 0.216, 0.085, side * 0.114);
      break;
    case "beard":
      oval(parts, hair, 0, y - 0.04, 0.104, 0.147, 0.117, 0.086);
      break;
    case "braids":
      for (const side of [-1, 1]) {
        for (let i = 0; i < 5; i++)
          oval(
            parts,
            hair,
            side * (0.161 - 0.009 * i),
            y + 0.08 - 0.084 * i,
            0.066 + 0.047 * i,
            0.05,
            0.071,
            0.047,
            side * (i % 2 ? 0.42 : -0.42),
          );
        oval(parts, straw, 0.121 * side, y - 0.282, 0.259, 0.039, 0.025, 0.039);
      }
      break;
    case "scarf":
      oval(parts, cap, 0, y + 0.21, -0.022, 0.205, 0.14, 0.196);
      oval(parts, cap, -0.19, y - 0.026, -0.112, 0.053, 0.18, 0.059, -0.32);
      break;
    case "curl":
      for (let i = -2; i <= 2; i++)
        oval(parts, hair, i * 0.063, y + 0.249 - Math.abs(i) * 0.027, 0.09, 0.073, 0.081, 0.072);
      break;
  }
}

function arms(parts: KitPart[], p: Person, pullingCart: boolean) {
  const y = 1;
  for (const side of [-1, 1]) {
    oval(parts, p.coat, side * 0.223, y + 0.317, 0, 0.117, 0.144, 0.119);
    band(parts, p.coat, y + 0.191, 0.236, 0.109, 0.089, side * 0.263, 0, side * 0.25);
    const arm = new CylinderGeometry(0.057, 0.092, 0.314, 6).rotateX(pullingCart ? 1.39 : Math.PI);
    const x = side * 0.295;
    parts.push(piece(arm, linen, x, pullingCart ? 1.066 : 0.959, pullingCart ? 0.152 : 0));
    oval(parts, p.skin, x, pullingCart ? 1.043 : 0.807, pullingCart ? 0.306 : 0, 0.076, 0.093, 0.076);
  }
}
