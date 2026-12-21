import { nativeResearchConstants as research } from "@bibliothecadao/eternum/game-client";
import { RealmLevels } from "@bibliothecadao/types";
import { researchScenario } from "./research-scenario";
import type { LabScenario } from "@/testing/frontier/facts";

export function oathSlotsScenario(): LabScenario {
  return researchScenario({ castle: RealmLevels.Empire, essence: 5_000, levels: { [research.STAMINA_RESEARCH]: 6 } });
}
