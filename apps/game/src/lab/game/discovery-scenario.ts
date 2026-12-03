import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { StructureType, TileOccupier, RESOURCE_PRECISION_BIGINT } from "@bibliothecadao/types";

import { actionsScenario, exploreTile } from "../../testing/frontier/actions-scenario";
import { siteAt } from "../../testing/frontier/after-battle-scenario";
import { wire, type LabFact, type LabScenario } from "@/testing/frontier/facts";

type Hex = { col: number; row: number };
type Discovery = (chain: NativeFactStore, tile: Hex) => LabFact[];

const CAMP_GUARD_TROOPS = 1_100n;

const camp: Discovery = (chain, tile) => {
  const army = chain.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  return siteAt(
    chain,
    tile,
    { ...army.troops, count: CAMP_GUARD_TROOPS * RESOURCE_PRECISION_BIGINT },
    StructureType.Camp,
  );
};

const mapSite =
  (category: TileOccupier, entity: number): Discovery =>
  (_chain, tile) => [
    {
      model: "TileOccupancy",
      key: `0x54${entity.toString(16)}`,
      value: wire({ game_id: 1, alt: false, ...tile, entity_id: entity, category, is_structure: false }),
    },
  ];

const DISCOVERIES: readonly Discovery[] = [
  camp,
  mapSite(TileOccupier.Shrine, 9_411),
  mapSite(TileOccupier.Well, 9_412),
];

const withoutTheArmysMove = (explored: LabFact[]) => explored.filter((fact) => fact.model !== "TileOccupancy");

const revealedHex = (revealed: LabFact[]): Hex => {
  const { col, row } = revealed[0]!.value as Hex;
  return { col, row };
};

export const discoveryScenario = (): LabScenario => {
  const actions = actionsScenario();
  let explores = 0;
  return {
    ...actions,
    answer: (command, chain, now) => {
      if (command.kind !== "Explore") return actions.answer(command, chain, now);
      const revealed = withoutTheArmysMove(exploreTile(command, chain, now));
      const discover = DISCOVERIES[explores % DISCOVERIES.length]!;
      explores += 1;
      return [...revealed, ...discover(chain, revealedHex(revealed))];
    },
  };
};
