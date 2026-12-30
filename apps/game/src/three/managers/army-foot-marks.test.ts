import { Color, Matrix4, Vector3 } from "three";
import { expect, it } from "vitest";

import { SIDE_HEX } from "@/tokens";

import { ArmyFootMarks } from "./army-foot-marks";

const ringOf = (marks: ArmyFootMarks, slot: number) => {
  const { r, g, b } = new Color().fromBufferAttribute(marks.mesh.instanceColor!, slot);
  const strongest = Math.max(r, g, b);
  return strongest === 0 ? "none" : ["red", "green", "blue"][[r, g, b].indexOf(strongest)];
};

const placeOf = (marks: ArmyFootMarks, slot: number) => {
  const matrix = new Matrix4();
  marks.mesh.getMatrixAt(slot, matrix);
  const { x, z } = new Vector3().setFromMatrixPosition(matrix);
  return [x, z];
};

it("an army of ours or an ally's stands in its side's ring, and a foe that takes its slot stands in none", () => {
  const marks = new ArmyFootMarks(3);
  [new Color(SIDE_HEX.own), new Color(SIDE_HEX.ally), null].forEach((ring, slot) =>
    marks.place(slot, new Vector3(slot, 0, 0), ring),
  );
  expect([0, 1, 2].map((slot) => ringOf(marks, slot))).toEqual(["green", "blue", "none"]);

  marks.place(0, new Vector3(5, 0, 2), null);
  expect(ringOf(marks, 0)).toBe("none");
  expect(placeOf(marks, 0)).toEqual([5, 2]);
  marks.dispose();
});
