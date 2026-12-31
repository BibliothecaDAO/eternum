import { Linter } from "eslint";
import { expect, it } from "vitest";
import { COURT_ICON_RULE, courtIconGuard } from "./court-icon-guards.mjs";

const linter = new Linter();
it.each(["ui/features/frontier", "launcher", "three/ui"])("guards the pictures in %s", (folder) => {
  const filename = `apps/game/src/${folder}/card.ts`;
  const rules = (source) => linter.verify(source, [courtIconGuard], { filename }).map(({ ruleId }) => ruleId);
  expect(
    rules('import { iconUrl as art } from "./icons"; art("wheat"); art("map-army"); art("fields"); art("picks");'),
  ).toEqual(Array(4).fill(COURT_ICON_RULE));
  expect(rules('import { troopMeaning as badge } from "./icons"; courtIcon("knight-t1");')).toEqual([
    COURT_ICON_RULE,
    COURT_ICON_RULE,
  ]);
  expect(rules('courtIcon("wheat"); courtIcon(readTroopMeaning(store, army)); iconUrl("beast-golem");')).toEqual([]);
});
