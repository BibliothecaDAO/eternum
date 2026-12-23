import { Mesh } from "three";
import { expect, it } from "vitest";
import { createHyperstructureKit } from "./hyperstructure-kit";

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
