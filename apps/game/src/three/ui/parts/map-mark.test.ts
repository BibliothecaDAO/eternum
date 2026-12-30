import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { mapMarkOf } from "./map-mark";

it("stands where it is told and draws its hexagon, its emblem and its side's shape, with no letters", () => {
  const mark = mapMarkOf(hudLook("frontier", false))({
    at: [10, 20],
    radius: 7,
    iconUrl: "/icon.png",
    emblem: { size: 18, y: -10 },
    tint: [0, 1, 0, 1],
    shape: "circle",
  });
  expect(mark.offset).toEqual([10, 20]);
  expect(mark.children.map(({ kind }) => kind)).toEqual(["box", "image", "image"]);
});
