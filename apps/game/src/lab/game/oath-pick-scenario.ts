import {
  armyEtherealLayer,
  chooseOath,
  DEEP_DEPTH,
  heldOaths,
  oathBit,
  oathCards,
  oathSlotsAt,
  rerollOath,
} from "@bibliothecadao/eternum";
import { nativeFragmentConstants, nativeOathConstants as oaths } from "@bibliothecadao/eternum/game-client";
import { encodeNativeCommand } from "@bibliothecadao/provider";
import { ResourcesIds, type TroopType } from "@bibliothecadao/types";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { currentArmy, currentResourceWeight, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { spireScenario } from "./spire-scenario";
import { freshPlace, wire, type LabCommand, type LabFact, type LabScenario } from "@/testing/frontier/facts";
import { accountItemHeld, fragmentsSpent, holdFragments } from "./shop-scenario";
import { troopStock } from "./troop-stock";
import { oathsHeldElsewhere, realmSlotKey } from "@bibliothecadao/eternum/troop-stamina";

const FRAGMENTS_HELD = 100n;
const HELD_SLOTS = oathSlotsAt(1);
const ARCHERS_AT_HOME = 300n;

export function oathPickScenario(
  full = false,
  game = spireScenario(),
  fightOath: number = oaths.POWER,
  category?: TroopType,
  rerollsHeld = 0,
): LabScenario {
  prepareOathArmy(game.store, full, fightOath, category);
  holdFragments(game.store, game.player, FRAGMENTS_HELD);
  game.store.applyFacts([accountItemHeld(game.player, "OathReroll", rerollsHeld)] as never);
  return {
    ...game,
    answer: (command, chain, now) =>
      answerDeletion(command, chain) ??
      answerChoice(command, chain, now) ??
      answerReroll(command, chain, game.player) ??
      game.answer(command, chain, now),
  };
}

export function withRageKeptElsewhere(game: LabScenario): LabScenario {
  const army = game.store.require("ExplorerTroops", { game_id: 1, explorer_id: SPIRE_ARMY });
  const { day } = game.store.require("ArmyDay", { game_id: 1, explorer_id: SPIRE_ARMY });
  const place = realmSlotKey(army, 1);
  if (game.store.get("RealmSlot", place)) throw new Error("The lab's second army slot is taken");
  game.store.applyFacts([
    {
      model: "RealmSlot",
      key: "0xae01",
      value: wire({
        ...place,
        ...freshPlace(day),
        explorer_id: 0,
        stamina: { amount: 0, settled_at: 0, remainder: 0 },
        oaths: oathBit(oaths.RAGE),
      }),
    },
  ] as never);
  return game;
}

function prepareOathArmy(store: NativeFactStore, full: boolean, fightOath: number, category?: TroopType) {
  const key = { game_id: 1, explorer_id: SPIRE_ARMY };
  const progress = store.require("ArmyProgress", key);
  const army = store.require("ExplorerTroops", key);
  const rules = store.require("SliceRules", { game_id: key.game_id });
  const slot = realmSlotKey(army, 0);
  store.applyFacts([
    ...troopStock(store, army.owner, ResourcesIds.Archer, ARCHERS_AT_HOME),
    {
      model: "ExplorerTroops",
      key: store.wireKeyOf("ExplorerTroops", key)!,
      value: wire({
        ...army,
        troops: { ...army.troops, category: category ?? army.troops.category, stamina: { Slot: slot.slot } },
      }),
    },
    {
      model: "RealmSlot",
      key: store.wireKeyOf("RealmSlot", slot) ?? `${slot.game_id}:${slot.structure_id}:${slot.slot}`,
      value: wire({
        ...slot,
        ...freshPlace(store.require("ArmyDay", key).day),
        explorer_id: army.explorer_id,
        stamina:
          "Inline" in army.troops.stamina
            ? army.troops.stamina.Inline
            : store.require("RealmSlot", realmSlotKey(army, army.troops.stamina.Slot)).stamina,
      }),
    },
    {
      model: "SliceRules",
      key: store.wireKeyOf("SliceRules", rules)!,
      value: wire({ ...rules, troop_stamina_config: { ...rules.troop_stamina_config, stamina_gain_per_tick: 0 } }),
    },
    {
      model: "ArmyProgress",
      key: store.wireKeyOf("ArmyProgress", key)!,
      value: wire({
        ...progress,
        oath_slots: HELD_SLOTS,
        oaths: full ? heldSet(HELD_SLOTS) : 0,
        oath_pick: offeredPick(fightOath),
      }),
    },
  ] as never);
}

export const offeredPick = (fightOath: number): number =>
  fightOath - 1 + ((oaths.FOX - 1) << 4) + ((oaths.RAGE - 1) << 8);

function heldSet(count: number): number {
  return [oaths.GIANTS, oaths.SKILL, oaths.PERFECTION]
    .slice(0, count)
    .reduce((mask, oath) => mask | (1 << (oath - 1)), 0);
}

function answerChoice(command: LabCommand, chain: NativeFactStore, now: number): LabFact[] | null {
  if (command.kind !== "ChooseOath") return null;
  const fields = command.span.slice(1).map(Number);
  const explorer_id = fields.shift()!;
  const expected = fields.shift()!;
  const oath = fields.shift() === 0 ? fields.shift()! : null;
  const replace = fields.shift() === 0 ? fields.shift()! : null;
  if (fields.length) throw new Error("Extra Oath command fields");
  const current = chain.require("ArmyProgress", { game_id: 1, explorer_id });
  const chosen = chooseOath(current, heldElsewhereOf(chain, explorer_id), expected, oath, replace);
  return [
    ...settleDeepChoice(chain, explorer_id, now),
    {
      model: "ArmyProgress",
      key: chain.wireKeyOf("ArmyProgress", current)!,
      value: wire(chosen),
    },
  ];
}

function answerReroll(command: LabCommand, chain: NativeFactStore, player: string): LabFact[] | null {
  if (command.kind !== "RerollOath") return null;
  const [explorer_id, expected, index, ...extra] = command.span.slice(1).map(Number);
  if (extra.length) throw new Error("Extra Oath reroll fields");
  if (armyEtherealLayer(chain, 1, explorer_id!) === DEEP_DEPTH) throw new Error("no oath is rerolled in the Deep");
  const current = chain.require("ArmyProgress", { game_id: 1, explorer_id: explorer_id! });
  const heldElsewhere = heldElsewhereOf(chain, explorer_id!);
  const unseen = [...heldOaths(current.oaths | heldElsewhere), ...oathCards(expected!)];
  const oath = Array.from({ length: 16 }, (_, at) => at + 1).find((id) => !unseen.includes(id));
  if (oath === undefined) throw new Error("No Oath left to reroll");
  return [
    {
      model: "ArmyProgress",
      key: chain.wireKeyOf("ArmyProgress", current)!,
      value: wire(rerollOath(current, heldElsewhere, expected!, index!, oath)),
    },
    rerollPaid(chain, player),
  ];
}

const heldElsewhereOf = (chain: NativeFactStore, explorer_id: number): number =>
  oathsHeldElsewhere(chain, { game_id: 1, explorer_id: BigInt(explorer_id) });

function rerollPaid(chain: NativeFactStore, player: string): LabFact {
  const held = chain.get("AccountItem", { game_id: 1, account: BigInt(player), item_kind: "OathReroll" })?.count ?? 0;
  return held > 0
    ? accountItemHeld(player, "OathReroll", held - 1)
    : fragmentsSpent(chain, player, BigInt(nativeFragmentConstants.ITEM_PRICE_OATH_REROLL));
}

function answerDeletion(command: LabCommand, chain: NativeFactStore): LabFact[] | null {
  if (command.kind !== "ManageTroops") return null;
  const explorer_id = BigInt(command.span.at(-1)!);
  const encoded = encodeNativeCommand(nativeBindings.commandAbi, {
    kind: "ManageTroops",
    value: { kind: "RemoveExplorer", value: explorer_id },
  });
  const payload = command.span;
  if (payload.length !== encoded.length || payload.some((field, index) => BigInt(field) !== BigInt(encoded[index]!)))
    return null;
  const key = { game_id: 1, explorer_id };
  chain.require("ExplorerTroops", key);
  chain.require("ArmyProgress", key);
  const slot = [...chain.entries("RealmSlot")].find(
    ([, row]) => row.game_id === key.game_id && row.explorer_id === explorer_id,
  );
  const tile = [...chain.entries("TileOccupancy")].find(
    ([, row]) => row.game_id === key.game_id && row.entity_id === explorer_id,
  );
  if (!slot || !tile) throw new Error("Deleted army has no slot or tile");
  return [
    ...(["ExplorerTroops", "ArmyProgress", "ArmyDay", "ArmyCombat"] as const).map((model) => ({
      model,
      key: chain.wireKeyOf(model, key)!,
      value: null,
    })),
    ...(["ResourceBalance", "ResourceProduction", "ResourceWeight"] as const).flatMap((model) =>
      [...chain.entries(model)]
        .filter(([, row]) => row.game_id === key.game_id && row.entity_id === explorer_id)
        .map(([key]) => ({ model, key, value: null })),
    ),
    { model: "TileOccupancy", key: tile[0], value: null },
    {
      model: "RealmSlot",
      key: slot[0],
      value: wire({
        ...slot[1],
        explorer_id: 0,
        stamina: { ...slot[1].stamina, amount: 0n, remainder: 0 },
        oaths: chain.require("ArmyProgress", key).oaths,
      }),
    },
  ];
}

function settleDeepChoice(chain: NativeFactStore, explorer_id: number, now: number): LabFact[] {
  const key = { game_id: 1, explorer_id };
  const deep = chain.get("DeepArmy", key);
  if (!deep) return [];
  const source = chain.require("ExplorerTroops", key);
  const army = currentArmy(chain, source, now);
  const rules = chain.require("SliceRules", { game_id: key.game_id });
  const weight = chain.get("ResourceWeight", { game_id: key.game_id, entity_id: explorer_id });
  return [
    { model: "ExplorerTroops", key: chain.wireKeyOf("ExplorerTroops", key)!, value: wire(army) },
    {
      model: "DeepArmy",
      key: chain.wireKeyOf("DeepArmy", key)!,
      value: wire({ ...deep, last_tick: Math.floor(now / Number(rules.tick_config.armies_tick_in_seconds)) }),
    },
    ...(weight
      ? [
          {
            model: "ResourceWeight",
            key: chain.wireKeyOf("ResourceWeight", weight)!,
            value: wire(currentResourceWeight(chain, weight, now)),
          },
        ]
      : []),
  ];
}
