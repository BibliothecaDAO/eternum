import { nativeOathConstants as oaths, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { answerTroopTransfer } from "@/testing/frontier/troop-transfer";
import { deepBattleTargetScenario } from "./battle-target-scenario";
import { HELD_SITE, siteId } from "./deep-scenario";
import { type LabCommand, type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";

const SITE = siteId(HELD_SITE);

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
  store.applyFacts([swornOaths(store)]);
  return {
    ...game,
    answer: (command, chain, now) =>
      answerTake(command, chain) ?? answerTroopTransfer(command, chain, now) ?? game.answer(command, chain, now),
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

function swornOaths(store: NativeFactStore) {
  const key = { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) };
  const progress = store.require("ArmyProgress", key);
  return {
    model: "ArmyProgress",
    key: store.wireKeyOf("ArmyProgress", key)!,
    value: wire({ ...progress, oath_slots: 4, oaths: (1 << (oaths.POWER - 1)) | (1 << (oaths.GIANTS - 1)) }),
  };
}
