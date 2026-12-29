import {
  entityHomeNamespace,
  expeditionRealmSite,
  expeditionSpires,
  isInTheDark,
  readExpeditionRules,
} from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { realmSlotKey } from "@bibliothecadao/eternum/troop-stamina";
import { BiomeType, getHexesWithinRadius, getNeighborHexes } from "@bibliothecadao/types";
import { landingThrough, SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { moveArmy } from "./actions-scenario";
import { deepScenario } from "./deep-scenario";
import { enterDepth, raisedSpire, revealedTile, spireTile } from "./spire-scenario";
import { wire, type LabScenario } from "@/testing/frontier/facts";

type Hex = { col: number; row: number };

const ARRIVAL_SEEN = 7;
const HOLLOW_SEEN = 16;

const seenAround = (...looks: [Hex, number][]): Hex[] => {
  const hexes = looks.flatMap(([at, reach]) => [at, ...getHexesWithinRadius(at.col, at.row, reach)]);
  return [...new Map(hexes.map(({ col, row }) => [`${col}:${row}`, { col, row }])).values()];
};

const besideTheSurfaceSpire = (store: NativeFactStore, now: number) => {
  const spire = expeditionSpires(store, 1, now).find(({ targetDepth }) => targetDepth === 1)!;
  const [{ col, row }] = getNeighborHexes(spire.col, spire.row);
  return { spire: { col: spire.col, row: spire.row }, arrival: { col, row } };
};

export const layerArrivals = (store: NativeFactStore, now: number): readonly [Hex, Hex, Hex] => {
  const surface = besideTheSurfaceSpire(store, now);
  const veil = landingThrough(store, surface.spire, 1, now);
  return [surface.arrival, veil.arrival, landingThrough(store, veil.spire, 2, now).arrival];
};

export function etherealDepthsScenario(): LabScenario {
  const scenario = deepScenario();
  const { store, startsAt } = scenario;
  const surface = besideTheSurfaceSpire(store, startsAt);
  const veil = landingThrough(store, surface.spire, 1, startsAt);
  const hollow = landingThrough(store, veil.spire, 2, startsAt);
  const army = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const slot = store.require("RealmSlot", realmSlotKey(army, 0));
  const tile = store.entityOccupancy(1, SPIRE_ARMY)!;
  const rules = readExpeditionRules(store, 1)!;
  const seen = [
    seenAround([veil.arrival, ARRIVAL_SEEN]),
    seenAround([hollow.spire, HOLLOW_SEEN], [hollow.arrival, ARRIVAL_SEEN]),
  ];
  store.applyFacts([
    { model: "DeepArmy", key: "0xdee7", value: null },
    { model: "TileOccupancy", key: store.wireKeyOf("TileOccupancy", tile)!, value: null },
    { model: "TileOccupancy", key: "0xef4", value: wire({ ...tile, ...surface.arrival }) },
    {
      model: "RealmSlot",
      key: store.wireKeyOf("RealmSlot", slot)!,
      value: wire({ ...slot, stamina: { ...slot.stamina, amount: 150n, settled_at: startsAt } }),
    },
    spireTile("0xef0", surface.spire, 900),
    ...raisedSpire(store, veil.spire, 1, startsAt),
    ...raisedSpire(store, hollow.spire, 2, startsAt),
    ...seen.flatMap((hexes, layer) =>
      hexes
        .filter((hex) => !isInTheDark(rules, hex))
        .map((hex, index) =>
          revealedTile(`0xe${layer + 1}${index.toString(16).padStart(3, "0")}`, hex, BiomeType.Grassland),
        ),
    ),
  ] as never);
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  return {
    ...scenario,
    opensOn: expeditionRealmSite(rules, entityHomeNamespace(realm.entity_id), startsAt)!,
    answer: (command, chain, now) =>
      command.kind === "Move"
        ? moveArmy(command, chain, now)
        : command.kind === "EnterDepth"
          ? enterDepth(command, chain, now)
          : scenario.answer(command, chain, now),
  };
}
