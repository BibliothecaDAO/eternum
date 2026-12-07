// @vitest-environment node
import { expect, it } from "vitest";
import { ResourcesIds } from "@bibliothecadao/types";
import { buildAutomationSkipMessage } from "@bibliothecadao/eternum/automation";
import { nonEmpty } from "@/testing/non-empty";

it("buildAutomationSkipMessage holds to each of its rules", () => {
  const cases: [string, Parameters<typeof buildAutomationSkipMessage>, unknown][] = [
    [
      "describes inactive production buildings with the resource name",
      [
        {
          resourceId: ResourcesIds.PaladinT2,
          reason: "No active production building",
        },
      ],
      "Paladin T2 has no active production building",
    ],
    [
      "describes troop input waits with the resource name",
      [
        {
          resourceId: ResourcesIds.KnightT2,
          reason: "Insufficient complex recipe inputs",
        },
      ],
      "Knight T2 waiting for recipe inputs",
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(buildAutomationSkipMessage(...input), rule).toEqual(expected);
  }
});
