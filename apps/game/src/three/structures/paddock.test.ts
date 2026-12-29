import { nonEmpty } from "@/testing/non-empty";
import { BuildingType } from "@bibliothecadao/types";
import { Mesh } from "three";
import { expect, it } from "vitest";
import { createHexceptionVillage } from "../scenes/hexception-terrain";
import { hexKey, latticeToWorld } from "../utils/hex-lattice";
import { joinedNaturePath, NATURE_PATHS, resolveNatureKit } from "./nature-kit";
import { FENCE, paddockEdges, paddockModels, paddocks } from "./paddock";

it.each([1, 2, 3])("gives %i touching Pastures one set of facilities and no rail across a join", (count) => {
  const plots = Array.from({ length: count }, (_, i) => ({ col: 9 + i, row: 12, category: BuildingType.Pasture }));
  const village = createHexceptionVillage({
    castle: { col: 10, row: 10 },
    boardRadius: 4,
    built: [],
    paved: [],
    wild: plots,
    paving: 3,
  });
  const models = paddockModels(plots, village);
  const { rails, gate } = paddocks(plots, village)[0]!;
  for (const { a, dx, dz } of nonEmpty(rails)) {
    const gap = Math.min(...rails.map(({ a: b }) => Math.hypot(a.x + dx - b.x, a.z + dz - b.z)));
    expect(gap).toBeLessThan(0.001);
  }
  const span = rails.map(({ a }) => Math.abs(a.z - gate.centre.z));
  expect(Math.max(...span)).toBeLessThan(0.72);
  if (count > 1)
    for (const plot of nonEmpty(plots.slice(1))) {
      const seam = latticeToWorld(plot.col - 0.5, plot.row);
      const banks = rails.filter(({ a }) => Math.abs(a.x - seam.x) < 0.001);
      expect(banks).toHaveLength(2);
      expect(Math.abs(banks[0]!.a.z - banks[1]!.a.z)).toBeGreaterThan(1.3);
    }
  const features = Array.from(models.values(), paddockEdges);
  expect(features).toHaveLength(count);
  for (const key of ["gate", "shed", "trough"] as const) expect(features.filter((f) => f[key] >= 0)).toHaveLength(1);
  for (const [index, plot] of nonEmpty(plots.entries())) {
    const path = joinedNaturePath(NATURE_PATHS.pasture, models.get(hexKey(plot))!);
    const { scene } = resolveNatureKit(path)!;
    const draws = scene.children.filter((n) => n instanceof Mesh);
    expect(draws).toHaveLength(1);
    const mesh = draws[0]!;
    expect(mesh.geometry.groups).toEqual([]);
    const p = mesh.geometry.getAttribute("position");
    let west = false,
      east = false;
    for (let i = 0; i < p.count; i++) {
      const top = p.getY(i);
      if (Math.abs(top - 0.19) > 0.001 && Math.abs(top - 0.24) > 0.001) continue;
      if (Math.abs(Math.abs(p.getX(i)) - FENCE) > 0.03 || Math.abs(p.getZ(i)) > 0.26) continue;
      if (p.getX(i) > 0) west = true;
      if (p.getX(i) < 0) east = true;
    }
    expect([west, east]).toEqual([index === 0, index === count - 1]);
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
});
