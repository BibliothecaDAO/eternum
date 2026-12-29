import {
  Quaternion,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  OctahedronGeometry,
  Vector3,
} from "three";
import { MeshBasicNodeMaterial } from "three/webgpu";
import { cameraPosition, modelPosition, positionGeometry, positionWorld } from "three/tsl";
import { combineParts, piece, type KitPart } from "../structures/realm-kit-primitives";
import { WORLD_FOG } from "./terrain-world-fog";

const turn = Math.PI * 2;
const at = (r: number, a: number, y: number) => new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
function petal(parts: KitPart[], a: number, r: number, h: number, breadth: number, shades: string[], lean: number) {
  const rows = 6;
  function point(i: number, side: number) {
    const u = i / rows,
      curve = a + u * lean;
    const spread = breadth * Math.sin(Math.PI * u) ** 0.8 * side;
    return at(
      0.35 + r * u,
      curve,
      0.08 + h * (u * u * 0.68 + 0.32 * Math.sin(Math.PI * u)) + Math.abs(spread) * 0.46,
    ).add(at(spread, curve + Math.PI / 2, 0));
  }
  for (let i = 0; i < rows; i++) {
    const coordinates: number[] = [];
    for (const side of [-1, 1]) {
      const root = point(i, 0),
        tip = point(i + 1, 0),
        l = point(i, side),
        k = point(i + 1, side);
      for (const p of [root, tip, k, k, l, root]) coordinates.push(p.x, p.y, p.z);
    }
    const shape = new BufferGeometry();
    shape.setAttribute("position", new Float32BufferAttribute(coordinates, 3));
    shape.computeVertexNormals();
    parts.push(piece(shape, shades[Math.floor(i / 2)]!));
  }
}
function bloom(parts: KitPart[]) {
  const colour = ["#7b4051", "#b46152", "#d79468"];
  for (let i = 0; i < 13; i++) {
    const a = (turn * i) / 13;
    const raised = Math.max(0, -Math.sin(a));
    petal(parts, a, 2.1 + raised * 0.65 + 0.28 * Math.sin(i * 9), 0.25 + raised * 1.95, 0.54, colour, 0.34);
  }
  for (let i = 0; i < 8; i++) {
    const a = (turn * i) / 8 + 0.28;
    petal(parts, a, 1.14, 0.35 + Math.max(0, -Math.sin(a)) * 2.15, 0.42, [colour[1]!, colour[2]!, "#deaa7c"], -0.18);
  }
  for (let i = 0; i < 19; i++) {
    const p = at(0.63 + 0.13 * Math.sin(i * 73), (turn * i) / 19, 0.3 + Math.sin(54 * i) * 0.2);
    parts.push(
      piece(new OctahedronGeometry(0.12).scale(0.72, 1.35, 0.72), i % 3 ? "#d68e52" : "#e0b086", p.x, p.y, p.z),
    );
  }
}
function glacier(parts: KitPart[]) {
  for (const side of [-1, 1])
    for (let i = 0; i < 10; i++) {
      const x = side * (1.45 + i * 0.29),
        z = -0.65 - 1.6 * Math.sin(i * 0.32);
      const h = (0.5 + 2.55 * Math.sin(i * 0.39 + 0.35) ** 2) * (i % 2 ? 0.72 : 1);
      const tilt = side * -0.46;
      const base = ["#34527a", "#5aa1cb", "#b7e5f4", "#ebffff"];
      for (let k = 0; k < 4; k++) {
        const rad = [0.35, 0.44, 0.31, 0.21, 0.01];
        const g = new CylinderGeometry(rad[k + 1], rad[k], h / 4, 5, 1, true)
          .translate(0, (h * (k + 0.5)) / 4, 0)
          .rotateZ(tilt);
        parts.push(piece(g, base[k]!, x, 0, z, 0.14 * Math.sin(i)));
      }
    }
}
function ruin(parts: KitPart[]) {
  const wall = "#463650",
    edge = "#a77562",
    stone = "#76536a";
  for (let tier = 1; tier <= 3; tier++) {
    for (let j = 0; j < 6 * tier; j++) {
      if ((j + tier) % 3 === 0 || (tier > 1 && j % 2 === 0)) continue;
      const a = ((j + 0.5) * turn) / (6 * tier);
      const radius = (7.5 * tier - 1.4) / Math.max(...[0, 1, 2].map((n) => Math.abs(Math.sin(a + (n * Math.PI) / 3))));
      const base = at(radius, a, 0);
      const height = 0.44 + Math.pow(Math.sin(j * 2.3 + tier), 2) * 1.85;
      const tilt = 0.42 * Math.sin(j * 1.8 + tier);
      const shaft = new CylinderGeometry(0.29, 0.4, height, 7, 1, true).translate(0, height / 2, 0);
      const vertices = shaft.getAttribute("position");
      const crown: number[] = [];
      for (let i = 0; i < 8; i++) {
        const cut = height + 0.16 * Math.sin((i % 7) * 4 + j) + vertices.getX(i) * 0.6;
        vertices.setY(i, cut);
        if (i > 0)
          crown.push(
            0,
            height - 0.09,
            0,
            vertices.getX(i),
            cut,
            vertices.getZ(i),
            vertices.getX(i - 1),
            vertices.getY(i - 1),
            vertices.getZ(i - 1),
          );
      }
      shaft.computeVertexNormals();
      const breakFace = new BufferGeometry();
      breakFace.setAttribute("position", new Float32BufferAttribute(crown, 3));
      breakFace.computeVertexNormals();
      const lean = (body: BufferGeometry, tint: string) => piece(body.rotateZ(tilt), tint, base.x, 0.12, base.z, a);
      parts.push(
        piece(new CylinderGeometry(0.46, 0.53, 0.22, 7), stone, base.x, 0.11, base.z, a),
        lean(shaft, wall),
        lean(breakFace, edge),
        lean(new CylinderGeometry(0.39, 0.4, 0.095, 7).translate(0, height * 0.32, 0), stone),
        piece(new OctahedronGeometry(0.21).scale(1.45, 0.66, 1), stone, base.x + 0.54, 0.08, base.z + 0.18, a),
      );
    }
  }
  for (const s of [-1, 1]) {
    const points = Array.from({ length: 11 }, (_, i) => {
      const u = i / 10;
      return new Vector3(s * (3.25 - 1.55 * u * u), 0.1 + 3.1 * Math.sin(u * 1.4), -0.5 - u * 1.4);
    });
    for (let i = 0; i < (s < 0 ? 9 : 6); i++) {
      const a = points[i]!,
        b = points[i + 1]!,
        mid = a.clone().lerp(b, 0.5);
      const delta = b.clone().sub(a);
      const w = i % 4 ? 0.43 : 0.61;
      const block = new BoxGeometry(w, delta.length() * 0.94, w * 1.25);
      block.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()));
      parts.push(piece(block, i % 4 ? wall : edge, mid.x, mid.y, mid.z));
    }
  }
}
export function landscapeHeart(place: "veil" | "hollow" | "deep") {
  const parts: KitPart[] = [];
  if (place === "veil") bloom(parts);
  if (place === "hollow") glacier(parts);
  if (place === "deep") ruin(parts);
  const material = new MeshBasicNodeMaterial({ vertexColors: true, side: DoubleSide });
  const eye = cameraPosition.sub(modelPosition);
  const ray = positionGeometry.sub(eye);
  const relief = positionGeometry.y.max(0).mul(0.012).add(0.006);
  material.positionNode = eye.add(ray.mul(eye.y.sub(relief).div(ray.y.negate().max(0.1))));
  if (place !== "deep") material.maskNode = WORLD_FOG.revealedHexAt(positionWorld.xz).greaterThan(0.7);
  const mesh = new Mesh(combineParts(parts), material);
  mesh.raycast = () => {};
  mesh.name = "Landscape relief " + place;
  return mesh;
}
