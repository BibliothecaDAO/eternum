import { aspects } from "@bibliothecadao/types";
import { Box3, Color, type Material, Mesh, Triangle, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { SIDE_HEX } from "@/tokens";
import { compileWebGLShaders } from "../test-utils/compile-webgl-shader";
import { createDeepGateKit, DEEP_GATE_HEIGHT, paintDeepGateSide } from "./deep-gate-kit";
import { isGroundLight } from "./procgen-ground-light";
import { trianglesOf } from "../test-utils/triangles";

const HEX_APOTHEM = Math.sqrt(3) / 2;
const MAX_GATE_TRIANGLES = 10_000;

const meshesOf = (aspect: (typeof aspects)[number]["id"]) => {
  const meshes: Mesh[] = [];
  createDeepGateKit(aspect).scene.traverse((part) => {
    if (part instanceof Mesh) meshes.push(part);
  });
  return meshes;
};

const portalOf = (meshes: Mesh[]) => meshes.find((mesh) => mesh.name.startsWith("deep-gate-portal"))!;

describe("the Deep gates, one dedicated gate per Aspect", () => {
  it("gives each Aspect its own silhouette, standing on its tile, inside the hex and under the gate height", () => {
    const silhouettes = new Set<string>();
    for (const { id } of aspects) {
      const body = meshesOf(id).filter((mesh) => !isGroundLight(mesh));
      const bounds = new Box3();
      for (const mesh of body) bounds.expandByObject(mesh);
      expect(bounds.min.y).toBeGreaterThanOrEqual(-0.05);
      expect(bounds.min.y).toBeLessThan(0.03);
      expect(bounds.max.y).toBeLessThanOrEqual(DEEP_GATE_HEIGHT + 0.03);
      expect(bounds.max.y).toBeGreaterThan(1.1);
      const maxX = Math.max(-bounds.min.x, bounds.max.x);
      const maxZ = Math.max(-bounds.min.z, bounds.max.z);
      expect(maxX).toBeLessThanOrEqual(HEX_APOTHEM - 0.08);
      expect(maxX + Math.sqrt(3) * maxZ).toBeLessThanOrEqual(2 * HEX_APOTHEM);
      let triangles = 0;
      const corners = [new Vector3(), new Vector3(), new Vector3()];
      const triangle = new Triangle();
      for (const mesh of body) {
        const position = mesh.geometry.getAttribute("position");
        const index = mesh.geometry.getIndex();
        const count = index?.count ?? position.count;
        triangles += trianglesOf(mesh.geometry);
        expect(Array.from(position.array).every(Number.isFinite), mesh.name).toBe(true);
        for (let face = 0; face < count; face += 3) {
          corners.forEach((corner, k) => corner.fromBufferAttribute(position, index ? index.getX(face + k) : face + k));
          triangle.set(corners[0], corners[1], corners[2]);
          expect(triangle.getArea(), `${mesh.name} face ${face / 3}`).toBeGreaterThan(1e-12);
        }
      }
      expect(triangles, `Aspect ${id} triangles`).toBeLessThanOrEqual(MAX_GATE_TRIANGLES);
      const size = bounds.getSize(new Vector3());
      silhouettes.add(`${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)}`);
    }
    expect(silhouettes.size).toBe(aspects.length);
  });

  it("opens a portal facing the camera inside its frame and lights the ground around its foot", () => {
    for (const { id } of aspects) {
      const meshes = meshesOf(id);
      const portal = portalOf(meshes);
      const normal = portal.geometry.getAttribute("normal");
      expect(Math.abs(normal.getZ(0))).toBeCloseTo(1, 5);
      expect(meshes.filter(isGroundLight)).toHaveLength(1);
      expect(compileWebGLShaders(portal).fragmentShader).toContain("void main");
    }
  });

  it("paints a gate of the viewer's own Aspect in the own side's colour and gives it back its own look after", () => {
    for (const { id } of aspects) {
      const gate = createDeepGateKit(id).scene;
      const portal = portalOf(gate.children as Mesh[]);
      const paint = (portal.material as Material).userData.deepGatePortal as {
        core: { value: Color };
        edge: { value: Color };
      };
      const look = [paint.core.value.getHex(), paint.edge.value.getHex()];
      expect(look).not.toEqual([new Color(SIDE_HEX.own).getHex(), new Color(SIDE_HEX.own).getHex()]);
      paintDeepGateSide(gate, SIDE_HEX.own);
      expect([paint.core.value.getHex(), paint.edge.value.getHex()]).toEqual([
        new Color(SIDE_HEX.own).getHex(),
        new Color(SIDE_HEX.own).getHex(),
      ]);
      paintDeepGateSide(gate, null);
      expect([paint.core.value.getHex(), paint.edge.value.getHex()]).toEqual(look);
    }
  });
});
