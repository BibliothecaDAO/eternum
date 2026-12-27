import { Matrix4, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { SitesGoingDown } from "./sites-going-down";

it("lowers a site straight into the ground at its full size, then lets it go once", () => {
  const sites = new SitesGoingDown();
  const gone = vi.fn();
  const placed = new Matrix4();
  const model = { height: 2, setMatrixAt: (_index: number, matrix: Matrix4) => void placed.copy(matrix) };
  sites.add([{ model, instanceIndex: 3, stood: new Matrix4().makeTranslation(5, 1, 7) }], gone);
  const at = () => new Vector3().setFromMatrixPosition(placed).toArray();

  sites.step(0.2);
  expect(at()).toEqual([5, expect.closeTo(0.5, 5), 7]);
  expect(new Vector3().setFromMatrixScale(placed).toArray()).toEqual([1, 1, 1]);

  sites.step(0.2);
  expect(at()).toEqual([5, expect.closeTo(-1, 5), 7]);
  expect(gone).not.toHaveBeenCalled();

  expect(sites.step(0.2)).toBe(true);
  expect(gone).toHaveBeenCalledTimes(1);
  expect(sites.step(1)).toBe(false);
  expect(gone).toHaveBeenCalledTimes(1);
});
