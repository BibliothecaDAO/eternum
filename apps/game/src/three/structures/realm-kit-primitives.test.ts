import { BoxGeometry, SphereGeometry } from "three";
import { expect, it } from "vitest";
import { combineParts } from "./realm-kit-primitives";

it("packs mixed parts in triangle order without changing seams, face normals or the source geometry", () => {
  const globe = new SphereGeometry(1, 6, 4);
  const crate = new BoxGeometry().deleteAttribute("normal");
  const parts = [
    { geometry: globe, color: "#cc7733" },
    { geometry: crate, color: "#334455" },
    { geometry: new BoxGeometry().toNonIndexed(), color: "#bb9988" },
  ];
  const expanded = combineParts(
    parts.map(({ geometry, color }) => ({ geometry: geometry.index ? geometry.toNonIndexed() : geometry, color })),
  );
  const packed = combineParts(parts);

  expect(packed.index!.count).toBe(globe.index!.count + 72);
  expect(packed.index!.array).toEqual(expanded.index!.array);
  for (const name of ["position", "normal", "uv", "color"]) {
    expect(packed.getAttribute(name).array).toEqual(expanded.getAttribute(name).array);
  }
  expect(globe.hasAttribute("color")).toBe(false);
  expect(crate.hasAttribute("normal")).toBe(false);
});
