import type { LabScenario } from "@/testing/frontier/facts";
import { oathSlotsScenario } from "./oath-slots-scenario";
import { labQuestRulesFact } from "../../testing/frontier/quest-scenario";
import { raceScenario } from "../../testing/frontier/race-scenario";
import { seedArmyRelics } from "../../testing/frontier/relics-scenario";

export function panelsScenario(): LabScenario {
  const scenario = oathSlotsScenario();
  scenario.store.applyFacts([...seedArmyRelics(scenario.startsAt), labQuestRulesFact()] as never);
  return {
    ...scenario,
    history: raceScenario().history?.slice(-8),
  };
}
