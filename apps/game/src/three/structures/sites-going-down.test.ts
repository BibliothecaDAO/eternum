import { Matrix4, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { SitesGoingDown } from "./sites-going-down";

it("sinks a site where it stood, then closes its floor, and gives its place back after the half second its fire takes", () => {
  const sites = new SitesGoingDown();
  const gone = vi.fn();
  const placed = new Matrix4();
  const model = { setMatrixAt: (_index: number, matrix: Matrix4) => void placed.copy(matrix) };
  sites.add([{ model, instanceIndex: 3, stood: new Matrix4().makeTranslation(5, 1, 7) }], gone);
  const size = () => new Vector3().setFromMatrixScale(placed).toArray();

  sites.step(0.125);
  expect(size()).toEqual([1, 0.75, 1]);
  sites.step(0.25);
  expect(size()).toEqual([0.5, 0.25, 0.5]);
  expect(new Vector3().setFromMatrixPosition(placed).toArray()).toEqual([5, 1, 7]);
  expect(gone).not.toHaveBeenCalled();

  expect(sites.step(0.125)).toBe(true);
  expect(gone).toHaveBeenCalledTimes(1);
  expect(sites.step(1)).toBe(false);
  expect(gone).toHaveBeenCalledTimes(1);
});
