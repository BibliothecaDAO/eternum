import { expect, it } from "vitest";
import { resolveWorldmapHexClickPlan } from "./worldmap-selection-routing";
import { nonEmpty } from "@/testing/non-empty";

it("resolveWorldmapHexClickPlan holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveWorldmapHexClickPlan>, unknown][] = [
    ["ignores clicks when there is no target hex", [{ hexCoords: null, accountAddress: 7n }], { kind: "ignore" }],
    [
      "selects the player's own army",
      [
        {
          hexCoords: { col: 1, row: 1 },
          accountAddress: 7n,
          army: { id: 101, owner: 7n },
        },
      ],
      {
        kind: "select",
        isMine: true,
        selection: {
          type: "army",
          entityId: 101,
        },
      },
    ],
    [
      "selects the player's own structure when no owned army is present",
      [
        {
          hexCoords: { col: 1, row: 1 },
          accountAddress: 7n,
          structure: { id: 202, owner: 7n },
        },
      ],
      {
        kind: "select",
        isMine: true,
        selection: {
          type: "structure",
          entityId: 202,
        },
      },
    ],
    [
      "clears entity selection for empty tiles",
      [
        {
          hexCoords: { col: 1, row: 1 },
          accountAddress: 7n,
        },
      ],
      {
        kind: "select",
        isMine: false,
        selection: {
          type: "clear",
        },
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveWorldmapHexClickPlan(...input), rule).toEqual(expected);
  }
});
