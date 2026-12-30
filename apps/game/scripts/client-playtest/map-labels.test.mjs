import { describe, expect, it } from "vitest";
import { tileOfFace } from "./map-labels.mjs";

const PAGE = { width: 390, height: 844 };
const BOX = { left: 100, top: 500, width: 60, height: 20, bottom: 520 };

const aimAt = ({ view = "token", atFeet = false, shown = true }) => {
  const face = {
    getClientRects: () => (shown ? [BOX] : []),
    getBoundingClientRect: () => BOX,
    dataset: { labelFace: view },
    closest: () => ({ hasAttribute: (name) => atFeet && name === "data-at-feet" }),
  };
  const read = new Function("face", "innerWidth", "innerHeight", `return ${tileOfFace("face", 50)}`);
  return read(face, PAGE.width, PAGE.height);
};

describe("where a play aims for the thing a label names", () => {
  it("aims at the model when there is no label", () => {
    expect(aimAt({ view: "model" })).toEqual([-65, 88]);
  });

  it("aims below a count that floats over its thing", () => {
    expect(aimAt({})).toEqual([-65, 148]);
  });

  it("aims above a count that stands at its thing's feet", () => {
    expect(aimAt({ atFeet: true })).toEqual([-65, 58]);
  });

  it("aims below an open plate, which stands over its thing even when the count stands at the feet", () => {
    expect(aimAt({ atFeet: true, view: "open" })).toEqual([-65, 148]);
  });

  it("has nowhere to aim while the label is not drawn", () => {
    expect(aimAt({ shown: false })).toBeNull();
  });
});
