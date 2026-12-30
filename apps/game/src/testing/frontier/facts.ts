import type { GiftedSealCode, HeldRealm, JoinedShare } from "@realms-world/identity";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import type { HeraldHistoryEvent } from "@bibliothecadao/eternum/game-sync";
import { orderAspect, ordersOfAspect, type AspectId, type WorldChatMessage } from "@bibliothecadao/types";
import {
  nativeFactModels,
  nativeIdentifiers,
  type NativeModelName,
} from "../../../../../contracts/l3/world-native/schema/client.gen";
import { LAB_CHAIN_ID } from "@/lab/game/lab-shard";
import type { StandingPrompt } from "@/shell/standing-prompts";

export const LAB_GAME = {
  chainId: LAB_CHAIN_ID,
  gameId: 1,
  family: nativeIdentifiers.family.FRONTIER,
  url: "https://herald.lab.invalid",
} as const;
export const LAB_LINKED_WALLET = "0x456";

export type LabFact = { model: string; key: string; value: unknown };

const decimalKey = (key: string): string =>
  key
    .split(":")
    .map((part) => BigInt(part).toString())
    .join(":");

export const keyedAsHeldOnChain = (fact: LabFact): LabFact => {
  if (fact.value === null) return { ...fact, key: decimalKey(fact.key) };
  const held = new NativeFactStore();
  held.applyFacts([fact] as never);
  const [[key]] = [...held.entries(fact.model as NativeModelName)];
  return { ...fact, key: wireKey(fact.model as NativeModelName, key) };
};

export type LabCommand = { kind: string; fields: Record<string, string>; span: string[] };

export interface LabScenario {
  store: NativeFactStore;
  startsAt: number;
  player: string;
  opensOn: { col: number; row: number };
  answer: (command: LabCommand, chain: NativeFactStore, now: number) => LabFact[];
  later?: (chain: NativeFactStore, now: number, hours: number) => LabFact[];
  history?: HeraldHistoryEvent[];
  farSites?: Record<string, unknown>[];
  historyAnswersAt?: number;
  startDevice?: () => void;
  wallet?: string;
  asks?: readonly StandingPrompt[];
  held?: HeldRealm[];
  entersFromHome?: boolean;
  joined?: JoinedShare;
  gifted?: readonly GiftedSealCode[];
  scoped?: boolean;
  chat?: (zoneId: string) => readonly WorldChatMessage[];
}

export const freshPlace = (day: number | bigint) => ({ day, refills: 0, oaths: 0 });

export const wire = (value: unknown): Record<string, unknown> =>
  JSON.parse(JSON.stringify(value, (_, field) => (typeof field === "bigint" ? field.toString() : field)));

export const wireKey = (model: NativeModelName, key: string): string => {
  const fields = nativeFactModels[model].keys.map(
    (field) => nativeFactModels[model].fields[field as never],
  ) as unknown[];
  return key
    .split(":")
    .map((part, index) => {
      const type = fields[index];
      if (typeof type !== "object" || type === null || !("enum" in type)) return part;
      const variant = (type.enum as readonly string[]).indexOf(part);
      if (variant === -1) throw new Error(`${model} has no ${part} in its key`);
      return String(variant);
    })
    .join(":");
};

export const rowsOf = (store: NativeFactStore): LabFact[] =>
  (Object.keys(nativeFactModels) as NativeModelName[]).flatMap((model) =>
    [...store.entries(model)].map(([key, value]) => ({ model, key: wireKey(model, key), value: wire(value) })),
  );

const ordersOfHomes = (chain: NativeFactStore) =>
  [...chain.rows("HomeAspect")].flatMap(({ game_id, home, aspect }) => {
    const realm = chain.get("Structure", { game_id, entity_id: home });
    if (!realm || orderAspect(realm.metadata.order) !== null) return [];
    const order = ordersOfAspect(aspect as AspectId)[0]!.orderId;
    const key = chain.wireKeyOf("Structure", realm);
    return [{ model: "Structure", key, value: wire({ ...realm, metadata: { ...realm.metadata, order } }) }];
  });

export const chainOf = (scenario: LabScenario): NativeFactStore => {
  const chain = new NativeFactStore();
  chain.applyFacts(rowsOf(scenario.store) as never);
  chain.applyFacts(ordersOfHomes(chain) as never);
  chain.setSnapshot({ gameId: LAB_GAME.gameId, complete: true, actor: scenario.player, timestamp: scenario.startsAt });
  return chain;
};

export interface LabBattleSide {
  player: string;
  category: string;
  tier: string;
  before: bigint;
  after: bigint;
  roll: number;
}

export function labBattleSide(
  owner: string | bigint,
  troops: { category: string; tier: string },
  before: bigint,
  after: bigint,
): LabBattleSide {
  return {
    player: typeof owner === "bigint" ? `0x${owner.toString(16)}` : owner,
    category: troops.category,
    tier: troops.tier,
    before,
    after,
    roll: 50,
  };
}

export function labBattleEvent(event: {
  key?: string;
  attackerId: number | bigint;
  defenderId: number | bigint;
  attackerOwner: number | bigint;
  defenderOwner: number | bigint;
  winnerId: number | bigint;
  coord: { x: number; y: number };
  attacker: LabBattleSide;
  defender: LabBattleSide;
  timestamp: number;
}): LabFact {
  return {
    model: "BattleEvent",
    key: event.key ?? `battle:${event.attackerId}:${event.defenderId}:${event.timestamp}`,
    value: wire({
      version: 1,
      game_id: 1,
      attacker_id: event.attackerId,
      defender_id: event.defenderId,
      attacker_owner: event.attackerOwner,
      defender_owner: event.defenderOwner,
      winner_id: event.winnerId,
      coord: event.coord,
      max_reward: [],
      attacker: event.attacker,
      defender: event.defender,
      timestamp: event.timestamp,
    }),
  };
}
