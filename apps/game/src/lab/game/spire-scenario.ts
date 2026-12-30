import { answerTroopTransfer } from "@/testing/frontier/troop-transfer";
import { castleAtTheCentre } from "@/testing/frontier/starting-home-facts";
import { placeRulesFacts } from "@/ui/features/frontier/build/nature-rules-fixture";
import { installLabGame } from "@/testing/frontier/fixture-game";
import {
  SPIRE_ARMY,
  SPIRE_DAY_NOW,
  applySpireDiscovery,
  foundSpire,
  landingThrough,
  recordSpire,
  spireDay,
} from "@/ui/features/frontier/spire-fixture";
import {
  armyAtItsSpire,
  DAYS_PER_BAG,
  entityHomeNamespace,
  expeditionRealmSite,
  isInTheDark,
  readExpeditionRules,
  seasonSeconds,
} from "@bibliothecadao/eternum";
import {
  BiomeType,
  BiomeTypeToId,
  getHexesWithinRadius,
  getNeighborHexes,
  RESOURCE_PRECISION,
  TileOccupier,
  type ResourcesIds,
} from "@bibliothecadao/types";

import {
  deepViewFor,
  nativeResearchConstants,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";

import { nativeTilePackingConstants } from "../../../../../contracts/l3/world-native/schema/client.gen";
import { frontierSeasonOnePreset as frontierPreset } from "../../../../../config/source/frontier/season-one";
import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { realmSlotKey } from "@bibliothecadao/eternum/troop-stamina";
import { researchRulesFact } from "@/ui/features/frontier/research/research-fixture";

/** A revealed tile's packed data: its biome alone. */
const tileData = (biome: BiomeType) => BigInt(BiomeTypeToId[biome]) * BigInt(nativeTilePackingConstants.BIOME_SCALE);

/** The biome each revealed tile of a lab game lies in, by its position. */
export type LabGround = (hex: { col: number; row: number }) => BiomeType;

const GRASSLAND: LabGround = () => BiomeType.Grassland;
/** Snow, bare rock and tundra in turn: the highest ground the map draws, as the playtest's snow fields rise. */
export const HIGH_GROUND: LabGround = ({ col, row }) =>
  [BiomeType.Snow, BiomeType.Bare, BiomeType.Tundra][(((col + 2 * row) % 3) + 3) % 3];
/**
 * The fixture's rules as Frontier plays them: hour-long day units, so a day outlasts a session; Frontier's own commands
 * and mode rules (config/source/frontier/native.ts), so the lab offers only what a Frontier game takes (an army fights a
 * site's guard, never another army or a player's holding); and wheat the only food a step burns
 * (config/source/frontier/base.ts), since the realm holds no fish.
 */
const frontierRules = (rules: NativeRows["SliceRules"]) => {
  const wired = wire(rules) as { troop_stamina_config: object };
  return {
    ...wired,
    day_unit_seconds: 3600,
    command_mask: String(frontierPreset.commandMask),
    mode_rules: frontierPreset.modeRules,
    troop_stamina_config: { ...wired.troop_stamina_config, stamina_explore_fish_cost: 0, stamina_travel_fish_cost: 0 },
  };
};

export const spireScenario = (ground: LabGround = GRASSLAND): LabScenario => {
  // The HUD's whole game (its buildings, rules and recipes) on the spire's day.
  const store = installLabGame("frontier", false, () => {
    const day = spireDay();
    recordSpire(day.store, 0, day.spire);
    return day;
  });
  const rules = readExpeditionRules(store, 1)!;
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const site = expeditionRealmSite(rules, entityHomeNamespace(realm.entity_id), SPIRE_DAY_NOW)!;
  const tile = (key: string, col: number, row: number): LabFact =>
    revealedTile(key, { col, row }, ground({ col, row }));
  const sliceRules = frontierRules(store.require("SliceRules", { game_id: 1 }));
  const registry = store.require("GameRegistry", { game_id: 1 });
  const seasonBags = frontierPreset.race.seasonDays / DAYS_PER_BAG;
  const endsAt = Number(registry.start_main_at) + seasonSeconds(seasonBags, sliceRules.day_unit_seconds);
  store.applyFacts([
    castleAtTheCentre(realm.entity_id),
    { model: "SliceRules", key: "0x100", value: sliceRules },
    {
      model: "GameRegistry",
      key: "0x3",
      value: {
        ...(wire(registry) as object),
        end_at: String(endsAt),
        scheduled_end_at: String(endsAt),
      },
    },
    // The camp the card fixture keeps on another region is no part of this game.
    { model: "Structure", key: "0x71", value: null },
    { model: "ExpeditionSite", key: "0x72", value: null },
    { model: "Guard", key: "0x73", value: null },
    armyProgress(store, SPIRE_ARMY),
    researchRulesFact(),
    ...placeRulesFacts(),
    {
      model: "BoardRules",
      key: store.wireKeyOf("BoardRules", { game_id: 1 })!,
      value: wire({
        ...store.require("BoardRules", { game_id: 1 }),
        ration_step: BigInt(frontierPreset.board.rationStep * RESOURCE_PRECISION),
      }),
    },
    ...[site, ...getHexesWithinRadius(site.col, site.row, 4)]
      .filter((hex) => !store.get("TileOpt", { game_id: 1, alt: false, col: hex.col, row: hex.row }))
      .map((hex, index) => tile(`0x1ab7${index.toString(16)}`, hex.col, hex.row)),
  ] as never);
  return {
    store,
    startsAt: SPIRE_DAY_NOW,
    player: "0x111",
    opensOn: site,
    answer: (command, chain, now) =>
      command.kind === "EnterDepth"
        ? enterDepth(command, chain, now)
        : (answerTroopTransfer(command, chain, now) ?? []),
  };
};

export const enterDepth: LabScenario["answer"] = (command, chain, now) => {
  const explorerId = BigInt(command.fields.explorer_id);
  const depth = Number(command.fields.depth);
  const spire = armyAtItsSpire(chain, 1, explorerId, now);
  if (!spire || spire.targetDepth !== depth) throw new Error("The spire leads one layer down");
  const [key, army] = [...chain.entries("TileOccupancy")].find(([, row]) => row.entity_id === explorerId)!;
  const landed = (to: LabHex): LabFact[] => [
    { model: "TileOccupancy", key, value: null },
    { model: "TileOccupancy", key: `0x1abd${depth}`, value: wire({ ...army, ...to }) },
  ];
  if (depth === 3) {
    const { spacing } = readExpeditionRules(chain, 1)!;
    const { armies_tick_in_seconds } = chain.require("SliceRules", { game_id: 1 }).tick_config;
    const last_tick = String(Math.floor(now / Number(armies_tick_in_seconds)));
    return [
      ...landed(deepViewFor(chain, 1, spire.realm.entity_id, spacing, now)),
      {
        model: "DeepArmy",
        key: "0x1abc",
        value: { game_id: 1, explorer_id: String(explorerId), last_tick },
      },
    ];
  }
  const { spire: raised, arrival } = landingThrough(chain, spire, depth === 1 ? 1 : 2, now);
  const unseen = [raised, arrival].filter((hex) => !chain.get("TileOpt", { game_id: 1, alt: false, ...hex }));
  return [
    ...landed(arrival),
    ...unseen.map((hex, index) => revealedTile(`0x1abe${depth}${index}`, hex, BiomeType.Underground)),
    ...(chain.get("TileOccupancy", { game_id: 1, alt: false, ...raised })
      ? []
      : raisedSpire(chain, raised, depth === 1 ? 1 : 2, now)),
  ];
};

export const spireTile = (key: string, at: LabHex, entityId: number): LabFact => ({
  model: "TileOccupancy",
  key,
  value: {
    game_id: 1,
    alt: false,
    ...at,
    entity_id: entityId,
    category: TileOccupier.Spire,
    is_structure: false,
  },
});

export const raisedSpire = (store: NativeFactStore, at: LabHex, depth: 1 | 2, now: number): LabFact[] => [
  spireTile(`0x1abf${depth}`, at, 900 + depth),
  ...(depth === 1 ? [foundSpire(store, depth, at, now)] : []),
];

/** A tile revealed in `biome`, as the chain holds it. */
export const revealedTile = (key: string, hex: { col: number; row: number }, biome: BiomeType) => ({
  model: "TileOpt",
  key,
  value: { game_id: 1, alt: false, col: hex.col, row: hex.row, data: tileData(biome).toString() },
});

/** An army's troops row once it has paid `cost` stamina at `now`, as the chain writes it. */
export const armySpent = (chain: NativeFactStore, explorerId: bigint, cost: number | bigint, now: number): LabFact => {
  const [key, army] = [...chain.entries("ExplorerTroops")].find(([, row]) => row.explorer_id === explorerId)!;
  if ("Slot" in army.troops.stamina) {
    const slotKey = realmSlotKey(army, army.troops.stamina.Slot);
    const slot = chain.require("RealmSlot", slotKey);
    return {
      model: "RealmSlot",
      key: chain.wireKeyOf("RealmSlot", slotKey)!,
      value: wire({
        ...slot,
        stamina: { amount: slot.stamina.amount - BigInt(cost), settled_at: now, remainder: 0 },
      }),
    };
  }
  const stamina = army.troops.stamina;
  return {
    model: "ExplorerTroops",
    key,
    value: wire({
      ...army,
      troops: {
        ...army.troops,
        stamina: { Inline: { amount: stamina.Inline.amount - BigInt(cost), settled_at: now, remainder: 0 } },
      },
    }),
  };
};

/** A holding's balances once it has paid each cost, under the keys the chain holds them by. */
export const balancesPaid = (
  chain: NativeFactStore,
  entityId: bigint,
  costs: readonly { resource: ResourcesIds; amount: bigint }[],
): LabFact[] =>
  costs.map(({ resource, amount }) => {
    const [key, held] = [...chain.entries("ResourceBalance")].find(
      ([, row]) => row.entity_id === entityId && row.resource_type === resource,
    )!;
    if (held.balance < amount) throw new Error(`The lab's holding ${entityId} cannot pay ${amount} of ${resource}`);
    return { model: "ResourceBalance", key, value: wire({ ...held, balance: held.balance - amount }) };
  });

/** A tile beside the one given, revealed and empty: where a lab game stands a second thing by the spire's army. */
export const besideOnOpenLand = (store: NativeFactStore, beside: { col: number; row: number }) => {
  const taken = new Set([...store.entries("TileOccupancy")].map(([, row]) => `${row.col},${row.row}`));
  const open = getNeighborHexes(beside.col, beside.row).find(
    (hex) =>
      !taken.has(`${hex.col},${hex.row}`) &&
      store.get("TileOpt", { game_id: 1, alt: false, col: hex.col, row: hex.row }),
  );
  if (!open) throw new Error("The lab finds no open tile beside the spire's army");
  return { col: open.col, row: open.row };
};

export const armyDay = (store: NativeFactStore, explorerId: number, like: number = SPIRE_ARMY): LabFact => ({
  model: "ArmyDay",
  key: store.wireKeyOf("ArmyDay", { game_id: 1, explorer_id: explorerId }) ?? `0xad${explorerId}`,
  value: wire({ ...store.require("ArmyDay", { game_id: 1, explorer_id: BigInt(like) }), explorer_id: explorerId }),
});

export const armyProgress = (store: NativeFactStore, explorerId: number): LabFact => ({
  model: "ArmyProgress",
  key: store.wireKeyOf("ArmyProgress", { game_id: 1, explorer_id: explorerId }) ?? `0xaf${explorerId}`,
  value: {
    game_id: 1,
    explorer_id: String(explorerId),
    logistics: 0,
    oath_slots: nativeResearchConstants.OATH_SLOTS_FIRST,
    oaths: 0,
    oath_pick: 0,
  },
});

type LabHex = { col: number; row: number };

export function revealedLand(store: NativeFactStore, hexes: LabHex[]) {
  const rules = readExpeditionRules(store, 1)!;
  return hexes.filter((hex) => !isInTheDark(rules, hex));
}

/** A discovered Ethereal I portal opens only Ethereal II, using the same card and movement answer. */
export const discoveredSpireScenario = (
  revealedRound: (spire: LabHex) => LabHex[] = ({ col, row }) => getHexesWithinRadius(col, row, 4),
): LabScenario => {
  const scenario = spireScenario();
  const { spire } = applySpireDiscovery(scenario.store, 1);
  scenario.store.applyFacts(
    revealedLand(scenario.store, [spire, ...revealedRound(spire)]).map((hex, index) =>
      revealedTile(`0x5ff${index.toString(16)}`, hex, BiomeType.Underground),
    ) as never,
  );
  return {
    ...scenario,
    opensOn: spire,
  };
};
