import {
  emptyTransferLoadout,
  troopTransferOutcome,
  type TransferBody,
  type TransferLoadout,
} from "@bibliothecadao/eternum";
import {
  nativeRuleConstants,
  readDeepSite,
  type NativeFactStore,
  type NativeRows,
} from "@bibliothecadao/eternum/game-client";
import {
  readTroopStaminaRules,
  realmSlotKey,
  resolveExplorerTroops,
  staminaAt,
} from "@bibliothecadao/eternum/troop-stamina";
import { RESOURCE_PRECISION } from "@bibliothecadao/types";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { readArmyTransferLoadout, readGuardTransferLoadout } from "@/ui/features/frontier/troop-transfer-review";
import { type AbiItem, decodeCommandValue } from "./command-abi";
import { keyedAsHeldOnChain, type LabCommand, type LabFact, wire } from "./facts";

type TroopEnd = { kind: "Explorer"; value: bigint } | { kind: "Guard"; value: { structure_id: bigint; slot: bigint } };

type Transfer = {
  source: TroopEnd;
  target: TroopEnd;
  amount: bigint;
  expected_source_ends: { kind: "True" | "False" };
  expected_target_empty: { kind: "True" | "False" };
  expected_loadout: bigint;
};

const readTransfer = (command: LabCommand): Transfer | null => {
  if (command.kind !== "ManageTroops") return null;
  const decoded = decodeCommandValue(nativeBindings.commandAbi as unknown as AbiItem[], command.span) as unknown as {
    value: { kind: string; value: Transfer };
  };
  return decoded.value.kind === "Transfer" ? decoded.value.value : null;
};

export const answerTroopTransfer = (command: LabCommand, chain: NativeFactStore, now: number): LabFact[] | null => {
  const transfer = readTransfer(command);
  if (!transfer) return null;
  const { source, target, amount } = transfer;
  const outcome = transferOutcome(chain, source, target, amount, now);
  if (!expectationHolds(transfer, outcome.expectation)) throw new Error("Transfer outcome changed");
  const sourceTroops = troopsAt(chain, source)!;
  return [
    ...takenFrom(chain, source, sourceTroops.count - amount, outcome.ends.oaths, now),
    ...sentTo(chain, transfer, outcome.enters, now),
  ].map(keyedAsHeldOnChain);
};

const transferOutcome = (chain: NativeFactStore, source: TroopEnd, target: TroopEnd, amount: bigint, now: number) =>
  troopTransferOutcome(bodyAt(chain, source, now), bodyAt(chain, target, now), Number(amount) / RESOURCE_PRECISION);

const expectationHolds = (transfer: Transfer, expected: ReturnType<typeof transferOutcome>["expectation"]) =>
  (transfer.expected_source_ends.kind === "True") === expected.expected_source_ends &&
  (transfer.expected_target_empty.kind === "True") === expected.expected_target_empty &&
  transfer.expected_loadout === BigInt(expected.expected_loadout);

const bodyAt = (chain: NativeFactStore, end: TroopEnd, now: number): TransferBody => {
  if (end.kind === "Explorer") {
    const troops = troopsAt(chain, end)?.count ?? 0n;
    const read = readArmyTransferLoadout(chain, 1, Number(end.value), now);
    return { kind: "army", count: Number(troops) / RESOURCE_PRECISION, loadout: read?.loadout ?? emptyTransferLoadout };
  }
  const holder = readDeepSite(chain, now, end.value.structure_id, 1)?.garrisons.find(
    ({ slot }) => slot === Number(end.value.slot),
  );
  return {
    kind: "deep-slot",
    count: Number(holder?.troops.count ?? 0n) / RESOURCE_PRECISION,
    loadout: readGuardTransferLoadout(holder, now),
  };
};

type Troops = NativeRows["ExplorerTroops"]["troops"];

const guardKey = (end: Extract<TroopEnd, { kind: "Guard" }>) => ({
  game_id: 1,
  structure_id: end.value.structure_id,
  slot: Number(end.value.slot),
});

const troopsAt = (chain: NativeFactStore, end: TroopEnd): Troops | undefined =>
  end.kind === "Explorer"
    ? chain.get("ExplorerTroops", { game_id: 1, explorer_id: end.value })?.troops
    : chain.get("Guard", guardKey(end))?.troops;

const homeOf = (chain: NativeFactStore, end: TroopEnd): bigint | undefined =>
  end.kind === "Explorer"
    ? chain.require("ExplorerTroops", { game_id: 1, explorer_id: end.value }).owner
    : chain.get("GarrisonSlot", guardKey(end))?.home;

const takenFrom = (chain: NativeFactStore, end: TroopEnd, left: bigint, oaths: number, now: number): LabFact[] => {
  if (end.kind === "Guard") {
    const guard = chain.require("Guard", guardKey(end));
    if (left > 0n)
      return [{ model: "Guard", key: "0x0", value: wire({ ...guard, troops: { ...guard.troops, count: left } }) }];
    return (["Guard", "GarrisonSlot"] as const).flatMap((model) => {
      const key = chain.wireKeyOf(model, guardKey(end));
      return key ? [{ model, key, value: null }] : [];
    });
  }
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id: end.value });
  if (left > 0n)
    return [{ model: "ExplorerTroops", key: "0x0", value: wire({ ...army, troops: { ...army.troops, count: left } }) }];
  const tile = [...chain.entries("TileOccupancy")].find(([, row]) => row.entity_id === end.value);
  return [
    ...vacateSlot(chain, army, oaths, now),
    ...(tile ? [{ model: "TileOccupancy", key: tile[0], value: null }] : []),
    ...(["ExplorerTroops", "ArmyDay", "DeepArmy", "ArmyCombat", "ArmyProgress", "ArmyStamina"] as const).flatMap(
      (model) => {
        const key = chain.wireKeyOf(model, { game_id: 1, explorer_id: end.value });
        return key ? [{ model, key, value: null }] : [];
      },
    ),
  ];
};

type Army = NativeRows["ExplorerTroops"];

const vacateSlot = (chain: NativeFactStore, army: Army, oaths: number, now: number): LabFact[] => {
  const { stamina } = army.troops;
  if (!("Slot" in stamina)) return [];
  const slot = chain.require("RealmSlot", realmSlotKey(army, stamina.Slot));
  return [
    {
      model: "RealmSlot",
      key: "0x0",
      value: wire({ ...slot, explorer_id: 0, oaths, stamina: { settled_at: now, amount: 0, remainder: 0 } }),
    },
  ];
};

const settledBar = (chain: NativeFactStore, army: Army, now: number) => {
  const troops = resolveExplorerTroops(chain, army, now);
  if (!troops) throw new Error("Missing army stamina");
  const rules = readTroopStaminaRules(chain, army.game_id);
  const { tick_config } = chain.require("SliceRules", army);
  const { amount, settled_at, remainder } = staminaAt(troops, now, rules, Number(tick_config.armies_tick_in_seconds));
  return { amount, settled_at, remainder };
};

const receiveTroops = (
  chain: NativeFactStore,
  explorer_id: bigint,
  source: TroopEnd,
  amount: bigint,
  now: number,
): LabFact[] => {
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id });
  const troops = { ...army.troops, count: army.troops.count + amount };
  const changes: LabFact[] = [];
  if (source.kind === "Explorer") {
    const from = chain.require("ExplorerTroops", { game_id: 1, explorer_id: source.value });
    const sent = settledBar(chain, from, now);
    const held = settledBar(chain, army, now);
    const stamina = sent.amount < held.amount ? sent : held;
    if ("Slot" in troops.stamina) {
      const slot = chain.require("RealmSlot", realmSlotKey(army, troops.stamina.Slot));
      changes.push({ model: "RealmSlot", key: "0x0", value: wire({ ...slot, stamina }) });
    } else troops.stamina = { Inline: stamina };
    troops.battle_cooldown_end = Math.max(troops.battle_cooldown_end, from.troops.battle_cooldown_end);
  }
  return [...changes, { model: "ExplorerTroops", key: "0x0", value: wire({ ...army, troops }) }];
};

const sentTo = (
  chain: NativeFactStore,
  { source, target: end, amount }: Transfer,
  enters: TransferLoadout,
  now: number,
): LabFact[] => {
  if (end.kind === "Explorer") return receiveTroops(chain, end.value, source, amount, now);
  const sent = troopsAt(chain, source)!;
  const home = homeOf(chain, source);
  const held = chain.get("Guard", guardKey(end));
  if (held && held.troops.count > 0n)
    return [
      {
        model: "Guard",
        key: "0x0",
        value: wire({ ...held, troops: { ...held.troops, count: held.troops.count + amount } }),
      },
    ];
  const relic = (kind: TransferLoadout["active"][number]["kind"]) => enters.active.find((each) => each.kind === kind);
  const [blade, ward, antidote] = [relic("Blade"), relic("Ward"), relic("Antidote")];
  const cleared = Object.fromEntries(Object.keys(sent.boosts).map((field) => [field, 0])) as Troops["boosts"];
  const guard = {
    game_id: 1,
    structure_id: end.value.structure_id,
    slot: Number(end.value.slot),
    troops: {
      ...sent,
      count: amount,
      boosts: {
        ...cleared,
        incr_damage_dealt_percent_num: blade ? blade.rank * nativeRuleConstants.RELIC_BLADE_BPS : 0,
        incr_damage_dealt_end_at: blade?.expiresAt ?? 0,
        decr_damage_gotten_percent_num: ward ? ward.rank * nativeRuleConstants.RELIC_WARD_BPS : 0,
        decr_damage_gotten_end_at: ward?.expiresAt ?? 0,
      },
    },
    destroyed_tick: 0,
    oaths: enters.oaths,
    antidote: { rank: antidote?.rank ?? 0, expires_at: BigInt(antidote?.expiresAt ?? 0) },
  };
  return [
    { model: "Guard", key: "0x0", value: wire(guard) },
    ...(home === undefined ? [] : [{ model: "GarrisonSlot", key: "0x0", value: wire({ ...guardKey(end), home }) }]),
  ];
};
