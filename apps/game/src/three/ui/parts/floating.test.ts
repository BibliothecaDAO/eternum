import { expect, it } from "vitest";

import { hudLook } from "../hud-look";
import { kitOf } from "../ui-kit";
import { row, type UiText } from "../ui-node";

const look = hudLook("frontier", false);

const figure = row([], { key: "wheat", width: 80, height: 28 });
const over = (share: number, still = false) => kitOf(look).floating("+240", "ink", { over: figure, share, still });

it("stands where it appeared for a player who wants less motion", () => {
  const offsets = [0.2, 0.5, 0.9].map((share) => (over(share, true).children[1] as UiText).offset);
  expect(offsets).toEqual([
    [0, -20],
    [0, -20],
    [0, -20],
  ]);
});

it("takes no more room than the figure it stands on", () => {
  expect(over(0.5)).toMatchObject({ key: "wheat", width: 80, height: 28 });
});
