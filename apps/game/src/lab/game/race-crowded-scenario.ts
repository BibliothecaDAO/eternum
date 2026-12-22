import { dayOf, readExpeditionRules } from "@bibliothecadao/eternum";

import { type LabFact, type LabScenario } from "@/testing/frontier/facts";
import { boonDayFacts, withBoonToday } from "@/lab/game/boon-scenario";
import { raceScenario } from "@/lab/game/race-scenario";

const ALTAR_MINUTES = [
  { aspect: 2, minutes: [1200, 940, 380, 300] },
  { aspect: 3, minutes: [0, 610, 1220, 0] },
  { aspect: 4, minutes: [120, 0, 0, 240] },
] as const;

export const raceCrowdedScenario = (): LabScenario => {
  const race = raceScenario();
  const secondDay = { ...race, startsAt: dayOf(readExpeditionRules(race.store, 1)!, race.startsAt)!.end + 60 };
  const scenario = withBoonToday(secondDay, { boon: "Worker", banes: [{ kind: "Warrior", sender: 2 }] });
  const { store, startsAt } = scenario;
  const { index: day } = dayOf(readExpeditionRules(store, 1)!, startsAt)!;
  store.applyFacts([
    ...ALTAR_MINUTES.map(({ aspect, minutes }) => altarMinutes(aspect, minutes)),
    ...boonDayFacts(store, 2, day, { boon: "Warrior" }),
  ] as never);
  return scenario;
};

const altarMinutes = (aspect: number, [traveller, hunter, worker, warrior]: readonly number[]): LabFact => ({
  model: "AltarMinutes",
  key: `0xa5c${aspect}`,
  value: { game_id: 1, aspect, traveller, hunter, worker, warrior },
});
