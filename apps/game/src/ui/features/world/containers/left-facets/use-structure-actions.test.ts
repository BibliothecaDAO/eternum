import { expect, it, vi } from "vitest";
import { nativeCommandBits } from "../../../../../../../../contracts/l3/world-native/schema/commands.gen";
import { nativePresetIdFor, nativePresetForId } from "../../../../../../../../config/source/native";
import { nonEmpty } from "@/testing/non-empty";

vi.mock("@/ui/features/settlement/production/production-modal", () => ({ ProductionModal: () => null }));

const { isStructureActionEnabled } = await import("./use-structure-actions");

const ACTIONS = ["build", "production", "military", "transfer"] as const;

const offeredIn = (mode: "frontier" | "blitz") => {
  const mask = nativePresetForId(nativePresetIdFor(mode)).commandMask;
  return ACTIONS.filter((id) =>
    isStructureActionEnabled(id, (command) => (mask & BigInt(nativeCommandBits[command])) !== 0n),
  );
};

it("realm actions follow the game's command mask holds to each of its rules", () => {
  const cases: [string, Parameters<typeof offeredIn>, unknown][] = [
    ["drops every action whose commands Frontier leaves out", ["frontier"], ["build", "military"]],
    ["keeps Blitz's actions", ["blitz"], ["build", "production", "military", "transfer"]],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(offeredIn(...input), rule).toEqual(expected);
  }
});
