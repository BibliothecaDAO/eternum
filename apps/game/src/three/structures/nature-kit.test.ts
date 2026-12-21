import { Box3, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { trianglesOf } from "../test-utils/triangles";
import { isProceduralModelPath, resolveProceduralModel } from "./procedural-model-resolver";

const PLACES = ["pond", "garden", "meadow", "orchard", "grove", "pasture"];
const EDGES = [0, 1, 2, 3, 4, 5];
const HEX_APOTHEM = Math.sqrt(3) / 2;
const LANE_FREE_APOTHEM = HEX_APOTHEM - 0.05;

function measure(path: string) {
  const { scene } = resolveProceduralModel(path)!;
  const reach = EDGES.map(() => 0);
  let meshes = 0;
  let roughestNormal = 0;
  scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    meshes++;
    const position = node.geometry.getAttribute("position");
    const normal = node.geometry.getAttribute("normal");
    for (let i = 0; i < position.count; i++) {
      const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
      roughestNormal = Math.max(roughestNormal, Number.isFinite(length) ? Math.abs(length - 1) : Infinity);
      for (const edge of EDGES) {
        const angle = (edge * Math.PI) / 3;
        const along = position.getX(i) * Math.cos(angle) + position.getZ(i) * Math.sin(angle);
        reach[edge] = Math.max(reach[edge]!, along);
      }
    }
  });
  return { meshes, reach, roughestNormal, triangles: trianglesOf(scene), minY: new Box3().setFromObject(scene).min.y };
}

describe("nature kit", () => {
  it.each(PLACES)("draws a %s on the ground, inside its own plot, within a building's budget", (place) => {
    const { meshes, reach, roughestNormal, triangles, minY } = measure(`procedural:nature:${place}`);
    expect(meshes).toBeGreaterThan(0);
    expect(meshes).toBeLessThanOrEqual(2);
    expect(roughestNormal).toBeLessThan(0.05);
    expect(triangles).toBeGreaterThan(500);
    expect(triangles).toBeLessThan(4000);
    expect(Math.abs(minY)).toBeLessThan(0.05);
    expect(Math.max(...reach)).toBeLessThan(LANE_FREE_APOTHEM);
  });

  it.each(PLACES)("carries a %s to the edge it shares with a neighbour, and to no other", (place) => {
    const { reach } = measure(`procedural:nature:${place}@1`);
    expect(reach[0]).toBeGreaterThanOrEqual(HEX_APOTHEM - 1e-3);
    expect(reach[3]).toBeLessThan(LANE_FREE_APOTHEM);
  });

  it("meets a neighbouring Garden halfway from both sides", () => {
    expect(measure("procedural:nature:garden@8").reach[3]).toBeGreaterThanOrEqual(HEX_APOTHEM - 1e-3);
  });

  it.each(["procedural:nature:lake", "procedural:nature:pond@64", "procedural:nature:pond@x"])("refuses %s", (path) => {
    expect(isProceduralModelPath(path)).toBe(false);
    expect(resolveProceduralModel(path)).toBeNull();
  });
});
