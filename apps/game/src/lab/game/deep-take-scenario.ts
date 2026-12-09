import { encodeNativeCommand } from "@bibliothecadao/provider";
import { nativeRuleConstants, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { nativeBindings } from "@/runtime/world/native-bindings";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { deepBattleTargetScenario } from "./battle-target-scenario";
import { HELD_SITE, siteId } from "./deep-scenario";
import { type LabCommand, type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";

const SITE = siteId(HELD_SITE);
const GUARD_SLOT = nativeRuleConstants.DEEP_GUARD_SLOTS - 1;

export function deepTakeScenario(): LabScenario {
  const game = deepBattleTargetScenario();
  const { store } = game;
  store.applyFacts(
    (["Guard", "GarrisonSlot"] as const).flatMap((model) =>
      [...store.entries(model)]
        .filter(([, row]) => row.structure_id === SITE)
        .map(([, row]) => ({ model, key: store.wireKeyOf(model, row)!, value: null })),
    ),
  );
  return {
    ...game,
    answer: (command, chain, now) =>
      answerTake(command, chain) ?? answerGuard(command, chain) ?? game.answer(command, chain, now),
  };
}

function answerTake(command: LabCommand, chain: NativeFactStore): LabFact[] | null {
  if (command.kind !== "BattleGuard" || BigInt(command.fields.defender_id) !== SITE) return null;
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(command.fields.attacker_id) });
  const home = chain.require("Structure", { game_id: 1, entity_id: army.owner });
  const aspect = chain.require("HomeAspect", { game_id: 1, home: army.owner }).aspect;
  const site = chain.require("DeepSite", { game_id: 1, entity_id: SITE });
  const structure = chain.require("Structure", { game_id: 1, entity_id: SITE });
  return [
    { model: "DeepSite", key: chain.wireKeyOf("DeepSite", site)!, value: wire({ ...site, aspect }) },
    {
      model: "Structure",
      key: chain.wireKeyOf("Structure", structure)!,
      value: wire({ ...structure, owner: home.owner }),
    },
  ];
}

function answerGuard(command: LabCommand, chain: NativeFactStore): LabFact[] | null {
  const amount = guardedAmount(command);
  if (amount === null) return null;
  const key = { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) };
  const army = chain.require("ExplorerTroops", key);
  return [
    {
      model: "ExplorerTroops",
      key: chain.wireKeyOf("ExplorerTroops", key)!,
      value: wire({ ...army, troops: { ...army.troops, count: army.troops.count - amount } }),
    },
    {
      model: "Guard",
      key: "0xd7a1",
      value: wire({
        game_id: 1,
        structure_id: SITE,
        slot: GUARD_SLOT,
        troops: { ...army.troops, count: amount },
        destroyed_tick: 0,
        oaths: 0,
      }),
    },
    {
      model: "GarrisonSlot",
      key: "0xd7a2",
      value: { game_id: 1, structure_id: String(SITE), slot: GUARD_SLOT, home: String(army.owner) },
    },
  ];
}

function guardedAmount(command: LabCommand): bigint | null {
  if (command.kind !== "ManageTroops") return null;
  const [one, two] = [1n, 2n].map((amount) => transferInto(amount));
  const at = one!.findIndex((field, index) => field !== two![index]);
  const sent = command.span.map(BigInt);
  const matches =
    sent.length === one!.length && sent.every((field, index) => index === at || field === BigInt(one![index]!));
  return matches ? sent[at]! : null;
}

const transferInto = (amount: bigint) =>
  encodeNativeCommand(nativeBindings.commandAbi, {
    kind: "ManageTroops",
    value: {
      kind: "Transfer",
      value: {
        source: { kind: "Explorer", value: SPIRE_ARMY },
        target: { kind: "Guard", value: { structure_id: SITE, slot: GUARD_SLOT } },
        amount,
        expected_source_ends: false,
        expected_target_empty: true,
        expected_loadout: 0,
      },
    },
  });
