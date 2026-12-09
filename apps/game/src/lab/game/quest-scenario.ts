import { readDailyQuest } from "@bibliothecadao/eternum";
import { ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";
import { nativeCommandBits } from "../../../../../contracts/l3/world-native/schema/commands.gen";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { type LabScenario, wire } from "@/testing/frontier/facts";
import { spireScenario } from "./spire-scenario";

const SEASON_QUESTS = release.definition.economy.quests.Some;

export const labQuestRulesFact = (key = "0xa70") => ({
  model: "QuestRules" as const,
  key,
  value: {
    game_id: 1,
    base_counts: SEASON_QUESTS.base_counts,
    labor: Number(SEASON_QUESTS.labor),
    essence: Number(SEASON_QUESTS.essence),
    bonus_percent: SEASON_QUESTS.bonus_percent,
  },
});

/** A completed quest on the real HUD; the lab supplies the contract's collection result. */
export function questScenario(): LabScenario {
  const scenario = spireScenario();
  const { store, startsAt } = scenario;
  const rules = store.require("SliceRules", { game_id: 1 });
  store.applyFacts([
    {
      model: "SliceRules",
      key: "0x100",
      value: { ...rules, command_mask: rules.command_mask | BigInt(nativeCommandBits.ClaimDailyQuest) },
    },
    ...[...store.entries("SettledRealm")].map(([key]) => ({ model: "SettledRealm", key, value: null })),
    ...[...store.entries("Seal")].map(([key]) => ({ model: "Seal", key, value: null })),
    labQuestRulesFact("0xa70"),
    resource(store, ResourcesIds.Labor, 500n * RESOURCE_PRECISION_BIGINT),
    resource(store, ResourcesIds.Essence, 0n),
  ]);
  const today = readDailyQuest(store, 1, 7, startsAt)!;
  store.applyFacts([
    {
      model: "QuestProgress",
      key: "0xa71",
      value: {
        game_id: 1,
        home: 7,
        day: today.day,
        progress: SEASON_QUESTS.base_counts[today.reading.known!.quest.id],
        completed_level: 1,
      },
    },
  ]);
  return {
    ...scenario,
    answer: (command, chain, now) => {
      if (command.kind !== "ClaimDailyQuest") return scenario.answer(command, chain, now);
      const home = Number(command.fields.home);
      const day = Number(command.fields.day);
      const quest = readDailyQuest(chain, 1, home, now);
      if (home !== 7 || day !== quest?.day || !quest.reading.known) throw new Error("Quest is not collectible");
      if (quest.reading.known.state === "collected") return [];
      if (quest.reading.known.state !== "done") throw new Error("Quest is not complete");
      const { reward } = quest.reading.known;
      const amount = reward.labor;
      const essence = reward.essence;
      return [
        {
          model: "LaborGrant",
          key: "0xa72",
          value: wire({ game_id: 1, home, day, account: scenario.player, amount, essence }),
        },
        resource(
          chain,
          ResourcesIds.Labor,
          chain.require("ResourceBalance", { game_id: 1, entity_id: home, resource_type: ResourcesIds.Labor }).balance +
            amount,
        ),
        resource(
          chain,
          ResourcesIds.Essence,
          chain.require("ResourceBalance", { game_id: 1, entity_id: home, resource_type: ResourcesIds.Essence })
            .balance + essence,
        ),
      ];
    },
  };
}

function resource(store: LabScenario["store"], resource: ResourcesIds, balance: bigint) {
  const key = [...store.entries("ResourceBalance")].find(
    ([, row]) => row.entity_id === 7n && row.resource_type === resource,
  )?.[0];
  return {
    model: "ResourceBalance",
    key: key ?? `0xa8${resource.toString(16)}`,
    value: wire({ game_id: 1, entity_id: 7, resource_type: resource, balance }),
  };
}
