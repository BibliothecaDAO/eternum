import { dayOf, readExpeditionRules } from "@bibliothecadao/eternum";
import { nativeBaneConstants, nativeRaceConstants } from "@bibliothecadao/eternum/game-client";

import { type LabFact, type LabScenario } from "@/testing/frontier/facts";
import { withWorldBane } from "@/testing/frontier/bane-scenario";
import { raceScenario } from "@/testing/frontier/race-scenario";

const ALTAR_CHARGES = [
  [2, 940],
  [3, 610],
  [4, 120],
] as const;
const RIVAL_ASPECTS = [2, 3, 4] as const;
const YESTERDAY_ACTIVE = 5;

export const raceCrowdedScenario = (): LabScenario => {
  const race = raceScenario();
  const secondDay = { ...race, startsAt: dayOf(readExpeditionRules(race.store, 1)!, race.startsAt)!.end + 60 };
  const scenario = withWorldBane(secondDay, nativeBaneConstants.ASH_FALL);
  const { store, startsAt } = scenario;
  const { index: day } = dayOf(readExpeditionRules(store, 1)!, startsAt)!;
  store.applyFacts([
    ...ALTAR_CHARGES.map(([aspect, charge], index) => fact("AltarBar", `0xa5c${index}`, { aspect, charge })),
    ...RIVAL_ASPECTS.map((aspect, index) =>
      fact("AspectActivity", `0xa5d${index}`, { aspect, day: day - 1, active: YESTERDAY_ACTIVE }),
    ),
    fact("TriumphDay", "0xa5c4", { aspect: 2, stage: nativeRaceConstants.PALE_MOON_STAGE, day }),
    fact("BaneProgress", "0xa5c5", { aspect: 3, day, completed: YESTERDAY_ACTIVE, ended_at: startsAt - 60 }),
  ] as never);
  return scenario;
};

const fact = (model: string, key: string, value: object): LabFact => ({ model, key, value: { game_id: 1, ...value } });
