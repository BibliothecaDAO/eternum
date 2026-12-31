import { Linter } from "eslint";
import { expect, it } from "vitest";
import { COURT_ICON_RULE, courtIconGuard } from "./court-icon-guards.mjs";

const linter = new Linter();
const rules = (file, source) =>
  linter.verify(source, [courtIconGuard], { filename: `apps/game/src/${file}.ts` }).map(({ ruleId }) => ruleId);

it.each(["ui/features/frontier", "launcher/match-chat", "ui/features/event-feed"])(
  "guards the pictures in %s",
  (folder) => {
    const file = folder + "/card";
    expect(rules(file, 'import { troopMeaning as badge } from "./icons"; iconUrl("knight-t1");')).toEqual([
      COURT_ICON_RULE,
      COURT_ICON_RULE,
    ]);
    expect(rules(file, 'iconUrl("wheat"); iconUrl(readTroopMeaning(store, army)); iconUrl("beast-golem");')).toEqual(
      [],
    );
  },
);
it.each(["ui/features/frontier", "launcher", "three/ui", "ui/features/military"])(
  "refuses screen drawings in %s",
  (folder) => {
    expect(
      rules(folder + "/card", 'import { drawnUrl as draw } from "./svg"; draw(2,2,path); kit.courtMark(path);'),
    ).toEqual([COURT_ICON_RULE, COURT_ICON_RULE]);
  },
);
it("refuses local Frontier resolvers", () => {
  expect(rules("ui/features/frontier/frame/places", 'button({ iconUrl: iconUrl("chat") });')).toEqual([]);
  expect(
    rules(
      "ui/features/frontier/frame/court-icons",
      'export { iconUrl as courtIcon } from "@/ui/design-system/icon-meaning";',
    ),
  ).toEqual([COURT_ICON_RULE]);
  expect(rules("ui/features/frontier/frame/places", 'const placeMarks = {chat: iconUrl("chat")};')).toEqual([
    COURT_ICON_RULE,
  ]);
});
