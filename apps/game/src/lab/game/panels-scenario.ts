import type { LabScenario } from "@/testing/frontier/facts";
import { oathSlotsScenario } from "./oath-slots-scenario";
import { labQuestRulesFact } from "../../lab/game/quest-scenario";
import { raceScenario } from "../../lab/game/race-scenario";
import { seedArmyRelics } from "../../lab/game/relics-scenario";

export function panelsScenario(): LabScenario {
  const scenario = oathSlotsScenario();
  scenario.store.applyFacts([...seedArmyRelics(scenario.startsAt), labQuestRulesFact()] as never);
  return {
    ...scenario,
    history: raceScenario().history?.slice(-8),
  };
}
