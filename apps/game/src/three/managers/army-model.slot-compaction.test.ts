import { expect, it } from "vitest";

import { resolveArmySlotCompactionPlan } from "./army-slot-compaction";
import { nonEmpty } from "@/testing/non-empty";

it("resolveArmySlotCompactionPlan holds to each of its rules", () => {
  const cases: [string, Parameters<typeof resolveArmySlotCompactionPlan>, unknown][] = [
    [
      "compacts sparse slots into a dense lower range without changing entity ownership",
      [
        [
          { entityId: 11, slot: 5 },
          { entityId: 7, slot: 0 },
          { entityId: 9, slot: 3 },
        ],
      ],
      {
        needsCompaction: true,
        reassignments: [
          { entityId: 9, fromSlot: 3, toSlot: 1 },
          { entityId: 11, fromSlot: 5, toSlot: 2 },
        ],
      },
    ],
    [
      "does nothing when the slots are already dense",
      [
        [
          { entityId: 1, slot: 0 },
          { entityId: 2, slot: 1 },
        ],
      ],
      {
        needsCompaction: false,
        reassignments: [],
      },
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(resolveArmySlotCompactionPlan(...input), rule).toEqual(expected);
  }
});
