import { RealmLevels } from "@bibliothecadao/types";
import { researchScenario } from "./research-scenario";
import type { LabScenario } from "@/testing/frontier/facts";

export function oathSlotsScenario(): LabScenario {
  return researchScenario({ castle: RealmLevels.Kingdom, essence: 5_000, levels: {} });
}
