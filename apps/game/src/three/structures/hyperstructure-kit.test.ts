import { Mesh, Raycaster, Triangle, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { createHyperstructureKit } from "./hyperstructure-kit";

it("grounds the shared foundation and keeps every construction course flush at its ends", () => {
  const meshes = createHyperstructureKit().scene.children as Mesh[];
  meshes.forEach((mesh) => mesh.geometry.computeBoundingBox());
  const base = meshes.find((mesh) => mesh.name === "base")!;
  expect(base.geometry.boundingBox!.min.y).toBeCloseTo(0, 6);
  for (const course of nonEmpty(meshes.filter((mesh) => mesh.name.startsWith("course:")))) {
    expect(course.geometry.boundingBox!.min.y, course.name).toBeCloseTo(0, 6);
    expect(course.geometry.boundingBox!.max.y, course.name).toBeCloseTo(1, 6);
  }
  meshes.forEach((mesh) => mesh.geometry.dispose());
});

it("hands every tower whole parts of its own, whatever was done to the tower before", () => {
  const verticesOf = ({ geometry }: Mesh) => Array.from(geometry.getAttribute("position").array);
  const first = createHyperstructureKit().scene.children as Mesh[];
  const shaped = first.map(verticesOf);
  first.forEach(({ geometry }) => {
    geometry.getAttribute("position").array.fill(0);
    geometry.dispose();
  });
  const second = createHyperstructureKit().scene.children as Mesh[];
  expect(second.map(verticesOf)).toEqual(shaped);
  second.forEach(({ geometry }) => geometry.dispose());
});

describe("hyperstructure construction geometry", () => {
  it("has finite surface attributes and no collapsed faces after beveling and joining", () => {
    const kit = createHyperstructureKit();
    const triangle = new Triangle();
    for (const child of kit.scene.children) {
      const mesh = child as Mesh;
      const geometry = mesh.geometry;
      const positions = geometry.getAttribute("position");
      const index = geometry.getIndex();
      for (const name of ["position", "normal", "uv"]) {
        expect(Array.from(geometry.getAttribute(name).array).every(Number.isFinite), `${mesh.name} ${name}`).toBe(true);
      }
      const count = index?.count ?? positions.count;
      for (let face = 0; face < count; face += 3) {
        triangle.a.fromBufferAttribute(positions, index ? index.getX(face) : face);
        triangle.b.fromBufferAttribute(positions, index ? index.getX(face + 1) : face + 1);
        triangle.c.fromBufferAttribute(positions, index ? index.getX(face + 2) : face + 2);
        expect(triangle.getArea(), `${mesh.name} face ${face / 3}`).toBeGreaterThan(1e-12);
        expect(triangle.getNormal(new Vector3()).length(), mesh.name).toBeCloseTo(1, 6);
      }
      geometry.dispose();
    }
  });
});

it("supports every pillar foot across the open families' course seams", () => {
  const kit = createHyperstructureKit();
  const ray = new Raycaster();
  ray.ray.direction.set(0, -1, 0);
  for (const family of ["helix", "trident", "reliquary"]) {
    for (let course = 1; course < 8; course++) {
      const below = kit.scene.getObjectByName(`course:${family}:${course - 1}`) as Mesh;
      const above = kit.scene.getObjectByName(`course:${family}:${course}`) as Mesh;
      const positions = above.geometry.getAttribute("position");
      const indices = above.geometry.index;
      for (let vertex = 0; vertex < (indices?.count ?? positions.count); vertex += 3) {
        const points = [0, 1, 2].map((offset) =>
          new Vector3().fromBufferAttribute(positions, indices ? indices.getX(vertex + offset) : vertex + offset),
        );
        if (!points.every((point) => Math.abs(point.y) < 1e-6)) continue;
        const center = points.reduce((sum, point) => sum.add(point), new Vector3()).multiplyScalar(1 / 3);
        ray.ray.origin.set(center.x, 1.001, center.z);
        const hits = ray.intersectObject(below, false);
        expect(
          hits.some((hit) => hit.distance < 0.002),
          `${family} course ${course} foot at ${center.x}, ${center.z}`,
        ).toBe(true);
      }
    }
  }
  for (const child of kit.scene.children) (child as Mesh).geometry.dispose();
});
