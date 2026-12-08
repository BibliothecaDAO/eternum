import { expect, it } from "vitest";
import { shouldUseWorkerPathForArmy } from "./army-movement-path-strategy";
import { nonEmpty } from "@/testing/non-empty";

it("shouldUseWorkerPathForArmy holds to each of its rules", () => {
  const cases: [string, Parameters<typeof shouldUseWorkerPathForArmy>, unknown][] = [
    ["uses the worker pathfinder for player-owned movement", [{ isMine: true }], true],
    ["skips the worker pathfinder for foreign movement trails", [{ isMine: false }], false],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(shouldUseWorkerPathForArmy(...input), rule).toEqual(expected);
  }
});
