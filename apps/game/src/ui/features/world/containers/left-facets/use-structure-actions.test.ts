import { expect, it } from "vitest";
import { isCommandEnabled } from "@bibliothecadao/eternum";
import { nativePresetIdFor, nativePresetForId } from "../../../../../../../../config/source/native";
import { nonEmpty } from "@/testing/non-empty";
import { isStructureActionEnabled } from "./use-structure-actions";

const ACTIONS = ["build", "military"] as const;

const offeredIn = (mode: "frontier" | "blitz") => {
  const rules = { command_mask: nativePresetForId(nativePresetIdFor(mode)).commandMask };
  return ACTIONS.filter((id) => isStructureActionEnabled(id, (command) => isCommandEnabled(rules, command)));
};

it("realm actions follow the game's command mask holds to each of its rules", () => {
  const cases: [string, Parameters<typeof offeredIn>, unknown][] = [
    ["leaves the base out of Frontier, which places one building at a time", ["frontier"], ["military"]],
    ["keeps Blitz's actions", ["blitz"], ["build", "military"]],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(offeredIn(...input), rule).toEqual(expected);
  }
});
