import { nativeResearchConstants as research, type NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { RealmLevels, ResourcesIds, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { actionsScenario } from "./actions-scenario";
import { nextResearch, researchedFact } from "@/ui/features/frontier/research/research-fixture";
import { wire, type LabCommand, type LabFact, type LabScenario } from "@/testing/frontier/facts";
import { balancesPaid } from "./spire-scenario";

const RESEARCHED_REALM = {
  castle: RealmLevels.Empire,
  essence: 100_000,
  levels: {
    [research.FIELDS_RESEARCH]: 6,
    [research.RATIONS_RESEARCH]: 19,
    [research.OATH_SLOTS_RESEARCH]: 2,
    [research.LORE_RESEARCH]: 0,
  } as Readonly<Record<number, number>>,
};

export const researchScenario = ({
  castle = RealmLevels.City as RealmLevels,
  essence,
  levels,
}: {
  castle?: RealmLevels;
  essence: number;
  levels: Readonly<Record<number, number>>;
} = RESEARCHED_REALM): LabScenario => {
  const actions = actionsScenario();
  const realm = actions.store.require("Structure", { game_id: 1, entity_id: 7 });
  actions.store.applyFacts([
    {
      model: "Structure",
      key: actions.store.wireKeyOf("Structure", realm)!,
      value: wire({ ...realm, base: { ...realm.base, level: castle } }),
    },
    essenceHeld(actions.store, essence),
    ...Object.entries(levels).map(([row, level]) => researchedFact(Number(row), level)),
  ] as never);
  return {
    ...actions,
    answer: (command, chain, now) =>
      command.kind === "Research" ? learnTheRow(command, chain) : actions.answer(command, chain, now),
  };
};

/** Realm 7's Essence, under the key its balance is held by when it has one. */
const essenceHeld = (store: NativeFactStore, essence: number): LabFact => {
  const held = [...store.entries("ResourceBalance")].find(
    ([, row]) => row.entity_id === 7n && row.resource_type === ResourcesIds.Essence,
  );
  return {
    model: "ResourceBalance",
    key: held?.[0] ?? "0x1b20",
    value: {
      game_id: 1,
      entity_id: 7,
      resource_type: ResourcesIds.Essence,
      balance: String(BigInt(essence) * RESOURCE_PRECISION_BIGINT),
    },
  };
};

const learnTheRow = (command: LabCommand, chain: NativeFactStore): LabFact[] => {
  const structureId = BigInt(command.fields.structure_id);
  const row = Number(command.fields.row);
  const { level, essence } = nextResearch(chain, structureId, row);
  return [
    researchedFact(row, level, structureId),
    ...(row === research.DOCTRINE_RESEARCH
      ? [researchedFact(research.DOCTRINE_KIND, Number(command.fields.troop), structureId)]
      : []),
    ...balancesPaid(chain, structureId, [{ resource: ResourcesIds.Essence, amount: essence }]),
  ];
};
