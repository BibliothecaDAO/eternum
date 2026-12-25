import { Matrix4, Vector3 } from "three";
import { expect, it, vi } from "vitest";
import { FadingFloors } from "./fading-floors";
import { SitesGoingDown } from "./sites-going-down";

const drawnFloor = (floors: FadingFloors) => {
  const stood = new Matrix4();
  floors.mesh.getMatrixAt(0, stood);
  return {
    at: new Vector3().setFromMatrixPosition(stood).toArray(),
    left: floors.mesh.geometry.getAttribute("floorLeft").getX(0),
    visible: floors.mesh.visible,
  };
};

it("lowers a site straight into the ground at its full size while its floor fades where it lies", () => {
  const floors = new FadingFloors();
  const sites = new SitesGoingDown(floors);
  const gone = vi.fn();
  const placed = new Matrix4();
  const model = {
    height: 2,
    standsOnItsFloor: true,
    setMatrixAt: (_index: number, matrix: Matrix4) => void placed.copy(matrix),
  };
  sites.add([{ model, instanceIndex: 3, stood: new Matrix4().makeTranslation(5, 1, 7) }], gone);
  const at = () => new Vector3().setFromMatrixPosition(placed).toArray();
  expect(drawnFloor(floors)).toEqual({ at: [5, 1, 7], left: 1, visible: true });

  sites.step(0.2);
  expect(at()).toEqual([5, expect.closeTo(0.5, 5), 7]);
  expect(new Vector3().setFromMatrixScale(placed).toArray()).toEqual([1, 1, 1]);
  expect(drawnFloor(floors)).toEqual({ at: [5, 1, 7], left: expect.closeTo(0.6, 5), visible: true });

  sites.step(0.2);
  expect(at()).toEqual([5, expect.closeTo(-1, 5), 7]);
  expect(gone).not.toHaveBeenCalled();

  expect(sites.step(0.2)).toBe(true);
  expect(gone).toHaveBeenCalledTimes(1);
  expect(drawnFloor(floors).visible).toBe(false);
  expect(sites.step(1)).toBe(false);
  expect(gone).toHaveBeenCalledTimes(1);
});
