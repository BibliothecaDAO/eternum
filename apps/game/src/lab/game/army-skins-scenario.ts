import { type AspectId, BiomeType, TileOccupier, TROOP_SKINS, TroopType } from "@bibliothecadao/types";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";

import { type LabFact, type LabScenario, wire } from "@/testing/frontier/facts";
import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { deepScenario } from "./deep-scenario";
import { heldSkin } from "./held-skin-scenario";
import { hexesAround, isTaken, mapSignsScenario } from "./map-signs-scenario";
import { armyProgress } from "./spire-scenario";

const OWN_REALM = 7n;
const DEEP_DAY = 1;

interface StandingArmy {
  readonly id: number;
  readonly home: bigint;
  readonly slot: number;
  readonly category: TroopType.Knight | TroopType.Archer;
}

const OCCUPIERS = {
  [TroopType.Knight]: TileOccupier.ExplorerKnightT1,
  [TroopType.Archer]: TileOccupier.ExplorerArcherT1,
} as const;

const RIVALS = [
  { home: 21n, owner: "0x521", aspect: 2 },
  { home: 22n, owner: "0x522", aspect: 3 },
  { home: 23n, owner: "0x523", aspect: 4 },
] as const satisfies readonly { home: bigint; owner: string; aspect: AspectId }[];

const RIVAL_ARMIES: readonly StandingArmy[] = [
  ...RIVALS.map(({ home }, index) => ({ id: 420 + index, home, slot: 0, category: TroopType.Knight as const })),
  { id: 430, home: RIVALS[0].home, slot: 1, category: TroopType.Archer },
];

export const LAB_OWN_ARCHER = 440;

export const deepArmySkinsScenario = (worn: boolean): LabScenario => {
  const deep = deepScenario("grown");
  const { store } = deep;
  const own = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const home = store.require("Structure", { game_id: 1, entity_id: own.owner });
  const armies: readonly StandingArmy[] = [
    { id: LAB_OWN_ARCHER, home: own.owner, slot: 1, category: TroopType.Archer },
    ...RIVAL_ARMIES,
  ];
  const at = store.entityOccupancy(1, SPIRE_ARMY)!;
  const free = hexesAround(at, 2).filter((hex) => !isTaken(store, hex));
  store.applyFacts([
    dressedAs(store, SPIRE_ARMY, TroopType.Knight),
    ...RIVALS.flatMap(({ home: entity_id, owner, aspect }, index): LabFact[] => [
      { model: "Structure", key: `0x5210${index}`, value: wire({ ...home, entity_id, owner }) },
      { model: "HomeAspect", key: `0x5211${index}`, value: { game_id: 1, home: String(entity_id), aspect } },
    ]),
    ...armies.flatMap((army, index) => armyBeside(store, army, free[index]!)),
    ...(worn ? everyArmySkinOf([home.owner, ...RIVALS.map(({ owner }) => owner)].map(BigInt)) : []),
  ] as never);
  return deep;
};

export const surfaceArmySkinsScenario = (worn: boolean, daySpent: number): LabScenario => {
  const field = mapSignsScenario(BiomeType.Grassland, daySpent);
  const { store } = field;
  const { owner } = store.require("Structure", { game_id: 1, entity_id: OWN_REALM });
  const inTheField = [...store.rows("ExplorerTroops")].filter((army) => army.owner === OWN_REALM);
  store.applyFacts([
    ...inTheField.map(({ explorer_id }, index) =>
      dressedAs(store, Number(explorer_id), index % 2 === 0 ? TroopType.Knight : TroopType.Archer),
    ),
    ...(worn ? everyArmySkinOf([BigInt(owner)]) : []),
  ] as never);
  return field;
};

const everyArmySkinOf = (accounts: readonly bigint[]) =>
  accounts.flatMap((account) => TROOP_SKINS.map(({ skin }) => heldSkin(account, skin)));

const dressedAs = (store: NativeFactStore, id: number, category: TroopType): LabFact => {
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(id) });
  return {
    model: "ExplorerTroops",
    key: store.wireKeyOf("ExplorerTroops", army)!,
    value: wire({ ...army, troops: { ...army.troops, category } }),
  };
};

const armyBeside = (
  store: NativeFactStore,
  { id, home, slot, category }: StandingArmy,
  hex: { col: number; row: number },
): LabFact[] => {
  const own = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const ownSlot = [...store.rows("RealmSlot")].find((row) => row.explorer_id === own.explorer_id)!;
  const at = store.entityOccupancy(1, SPIRE_ARMY)!;
  return [
    {
      model: "ExplorerTroops",
      key: `0x5212${id}`,
      value: wire({
        ...own,
        explorer_id: id,
        owner: home,
        troops: { ...own.troops, category, stamina: { Slot: slot } },
      }),
    },
    {
      model: "RealmSlot",
      key: `0x5213${id}`,
      value: wire({ ...ownSlot, day: DEEP_DAY, structure_id: home, slot, explorer_id: id }),
    },
    { model: "ArmyDay", key: `0x5214${id}`, value: { game_id: 1, explorer_id: String(id), day: String(DEEP_DAY) } },
    armyProgress(store, id),
    {
      model: "TileOccupancy",
      key: `0x5215${id}`,
      value: wire({ ...at, entity_id: id, category: OCCUPIERS[category], ...hex }),
    },
  ];
};
