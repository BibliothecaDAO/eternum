import { aspects } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { resolveHyperstructureDesign } from "@/three/structures/hyperstructure-design";

import { ASPECT_HYPERSTRUCTURE_SEEDS } from "./race-towers";

it("gives every Aspect its own procedural hyperstructure seed, family, crown and masonry tint", () => {
  const designs = aspects.map(({ id }) => resolveHyperstructureDesign(ASPECT_HYPERSTRUCTURE_SEEDS[id]));
  expect(new Set(aspects.map(({ id }) => ASPECT_HYPERSTRUCTURE_SEEDS[id])).size).toBe(aspects.length);
  expect(new Set(designs.map((design) => design.family)).size).toBe(aspects.length);
  expect(new Set(designs.map((design) => design.crown)).size).toBe(aspects.length);
  expect(new Set(designs.map((design) => design.masonryTint.join(","))).size).toBe(aspects.length);
});
