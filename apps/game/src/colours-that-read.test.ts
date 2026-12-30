import { aspectName, aspects } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { ASPECT_HEX, aspectOnSea, luminance } from "./tokens";

it("writes each Faction's name on the sea in its own colour, lightened only where that is too dark", () => {
  const written = aspects.map(({ id }) => [aspectName(id), aspectOnSea(id) === ASPECT_HEX[id]]);
  expect(written).toEqual([
    [aspectName(1), true],
    [aspectName(2), true],
    [aspectName(3), false],
    [aspectName(4), false],
  ]);
  const [darkest] = aspects.map(({ id }) => luminance(aspectOnSea(id))).toSorted((one, other) => one - other);
  expect((darkest! + 0.05) / (luminance("#214aa4") + 0.05)).toBeGreaterThanOrEqual(3);
});
