import { readDailyQuest, ResourceManager } from "@bibliothecadao/eternum";
import { dailyQuest, nativeQuestConstants } from "@bibliothecadao/eternum/game-client";
import { dailyQuests, ResourcesIds, RESOURCE_PRECISION_BIGINT, type QuestId } from "@bibliothecadao/types";
import { nativeCommandBits } from "../../../../../contracts/l3/world-native/schema/commands.gen";
import release from "../../../../../contracts/l3/world-native/schema/release-definition.json";
import { type LabCommand, type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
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

export const QUEST_SCENARIOS: Record<string, () => LabScenario> = Object.fromEntries(
  dailyQuests.flatMap(({ id, name }) => [
    [`quest-${name.toLowerCase()}`, () => questScenario(seedDrawing(id), false)],
    [`quest-${name.toLowerCase()}-done`, () => questScenario(seedDrawing(id))],
  ]),
);

export function seedDrawing(id: QuestId): bigint {
  let seed = 1n;
  while (dailyQuest(seed, 0) !== id) seed += 1n;
  return seed;
}

export function questScenario(seed?: bigint, completed = true): LabScenario {
  const scenario = spireScenario();
  const { store, startsAt } = scenario;
  openTheQuest(store, seed);
  store.applyFacts([
    resource(store, ResourcesIds.Labor, laborLimit(store) - 100n * RESOURCE_PRECISION_BIGINT),
    resource(store, ResourcesIds.Essence, 0n),
  ]);
  if (completed) store.applyFacts([completedQuest(store, startsAt)]);
  return {
    ...scenario,
    answer: (command, chain, now) =>
      command.kind === "ClaimDailyQuest"
        ? collectTheQuest(command, chain, now, scenario.player)
        : scenario.answer(command, chain, now),
  };
}

export function openTheQuest(store: LabScenario["store"], seed?: bigint) {
  const rules = store.require("SliceRules", { game_id: 1 });
  if (seed !== undefined) drawQuestsFrom(store, seed);
  store.applyFacts([
    {
      model: "SliceRules",
      key: "0x100",
      value: { ...rules, command_mask: rules.command_mask | BigInt(nativeCommandBits.ClaimDailyQuest) },
    },
    ...[...store.entries("SettledRealm")].map(([key]) => ({ model: "SettledRealm", key, value: null })),
    ...[...store.entries("Seal")].map(([key]) => ({ model: "Seal", key, value: null })),
    labQuestRulesFact("0xa70"),
  ]);
}

function laborLimit(store: LabScenario["store"]) {
  const limit = new ResourceManager(store, 7, 1).storeLimit(ResourcesIds.Labor);
  if (limit === undefined) throw new Error("Missing quest home storage");
  return limit;
}

export function collectTheQuest(
  command: LabCommand,
  chain: LabScenario["store"],
  now: number,
  player: string,
): LabFact[] {
  const home = Number(command.fields.home);
  const day = Number(command.fields.day);
  const quest = readDailyQuest(chain, 1, home, now);
  if (home !== 7 || day !== quest?.day || !quest.reading.known) throw new Error("Quest is not collectible");
  if (quest.reading.known.state === "collected") return [];
  if (quest.reading.known.state !== "done") throw new Error("Quest is not complete");
  const { reward } = quest.reading.known;
  const amount = reward.labor;
  const essence = reward.essence;
  const held = chain.require("ResourceBalance", {
    game_id: 1,
    entity_id: home,
    resource_type: ResourcesIds.Labor,
  }).balance;
  const room = laborLimit(chain) - held;
  const stored = room <= 0n ? 0n : room < amount ? room : amount;
  const cart = chain.get("RealmCart", { game_id: 1, structure_id: home });
  const waiting = cart?.day === BigInt(day) ? cart : undefined;
  return [
    {
      model: "LaborGrant",
      key: "0xa72",
      value: wire({ game_id: 1, home, day, account: player, amount, essence }),
    },
    resource(chain, ResourcesIds.Labor, held + stored),
    ...(stored < amount
      ? [
          {
            model: "RealmCart",
            key: chain.wireKeyOf("RealmCart", { game_id: 1, structure_id: home }) ?? "0xa73",
            value: wire({
              game_id: 1,
              structure_id: home,
              day,
              wheat: waiting?.wheat ?? 0n,
              labor: (waiting?.labor ?? 0n) + amount - stored,
            }),
          },
        ]
      : []),
    resource(
      chain,
      ResourcesIds.Essence,
      chain.require("ResourceBalance", { game_id: 1, entity_id: home, resource_type: ResourcesIds.Essence }).balance +
        essence,
    ),
  ];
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

function drawQuestsFrom(store: LabScenario["store"], seed: bigint) {
  const game = store.require("GameRegistry", { game_id: 1 });
  const key = store.wireKeyOf("GameRegistry", { game_id: 1 })!;
  store.applyFacts([{ model: "GameRegistry", key, value: wire({ ...game, seed }) }]);
}

function completedQuest(store: LabScenario["store"], startsAt: number) {
  const { day, reading } = readDailyQuest(store, 1, 7, startsAt)!;
  const { quest, target } = reading.known!;
  if (quest.id === nativeQuestConstants.UPGRADE)
    return { model: "QuestUpgrade" as const, key: "0xa71", value: { game_id: 1, home: 7, day } };
  return {
    model: "QuestProgress" as const,
    key: "0xa71",
    value: { game_id: 1, home: 7, day, progress: target, completed_level: 1 },
  };
}
