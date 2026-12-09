import { describe, expect, it } from "vitest";

import { frontierSeasonOnePreset } from "../../../../../config/source/frontier/season-one";
import { commandRoutes } from "../../../../../contracts/l3/world-native/schema/command-routes.mjs";
import { nativeCommandBits } from "../../../../../contracts/l3/world-native/schema/commands.gen";
import { STEP_SETS } from "../../../scripts/client-playtest/steps.mjs";
import { UNMEASURED_COMMANDS } from "../../../scripts/client-playtest/steps/shared.mjs";

const frontierCommands = (commandRoutes as { name: keyof typeof nativeCommandBits }[])
  .map(({ name }) => name)
  .filter((name) => (frontierSeasonOnePreset.commandMask & BigInt(nativeCommandBits[name])) !== 0n);

type ActionStep = { name: string; sends?: string };
const measured = new Set(
  Object.entries(STEP_SETS as Record<string, { steps: ActionStep[] }>)
    .filter(([list]) => list.startsWith("lab-actions"))
    .flatMap(([, { steps }]) => steps.flatMap((step) => step.sends ?? [])),
);

describe("click-to-result coverage", () => {
  it("measures every command a Frontier player sends, or says why not", () => {
    const uncovered = frontierCommands.filter(
      (command) => !measured.has(command) && !(UNMEASURED_COMMANDS as Record<string, string>)[command],
    );
    expect(uncovered).toEqual([]);
  });

  it("names as unmeasured only Frontier commands no step sends, each with a reason", () => {
    for (const [command, reason] of Object.entries(UNMEASURED_COMMANDS as Record<string, string>)) {
      expect(frontierCommands).toContain(command);
      expect(measured.has(command)).toBe(false);
      expect(reason.length).toBeGreaterThan(20);
    }
  });
});
