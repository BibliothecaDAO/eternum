import { SPIRE_ARMY } from "@/ui/features/frontier/spire-fixture";
import { expeditionSpireTile, readExpeditionRules } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { getHexDistance, getHexesWithinRadius } from "@bibliothecadao/types";

import { clearedCampAt } from "../../testing/frontier/after-battle-scenario";
import { type LabScenario, wire } from "@/testing/frontier/facts";
import { armyDay, armyProgress, spireScenario } from "../../testing/frontier/spire-scenario";

/** The realm's second army, standing on a camp it cleared. */
const SECOND_ARMY = 203;
/** The camp cleared with nobody on it. */
const EMPTY_CAMP = 712;

export const clearedCampScenario = (): LabScenario => {
  const spire = spireScenario();
  const { store } = spire;
  const first = store.require("ExplorerTroops", { game_id: 1, explorer_id: BigInt(SPIRE_ARMY) });
  const [, occupancy] = [...store.entries("TileOccupancy")].find(([, row]) => row.entity_id === BigInt(SPIRE_ARMY))!;
  const [held, empty] = campTiles(store, spire.opensOn, spire.startsAt);
  store.applyFacts([
    { model: "ExplorerTroops", key: "0x1ab97", value: wire({ ...first, explorer_id: SECOND_ARMY }) },
    { model: "TileOccupancy", key: "0x1ab98", value: wire({ ...occupancy, ...held, entity_id: SECOND_ARMY }) },
    armyProgress(store, SECOND_ARMY, 0),
    armyDay(store, SECOND_ARMY),
    clearedCampAt(held),
    clearedCampAt(empty, { key: "0x1ab99", entityId: EMPTY_CAMP }),
  ] as never);
  return spire;
};

/**
 * Two revealed, empty tiles of the realm's land two or more tiles from its spire and from each other: an army there is
 * not at its spire, whose card would stand for it.
 */
const campTiles = (store: NativeFactStore, site: { col: number; row: number }, now: number) => {
  const realm = store.require("Structure", { game_id: 1, entity_id: 7 });
  const spireTile = expeditionSpireTile(readExpeditionRules(store, 1)!, realm, now)!;
  const taken = [...store.entries("TileOccupancy")].map(([, row]) => ({ col: row.col, row: row.row }));
  const open = getHexesWithinRadius(site.col, site.row, 4).filter(
    (hex) =>
      store.get("TileOpt", { game_id: 1, alt: false, col: hex.col, row: hex.row }) &&
      [spireTile, ...taken].every((other) => getHexDistance(hex, other) >= 2),
  );
  const held = open[0];
  const empty = open.find((hex) => getHexDistance(hex, held) >= 2);
  if (!held || !empty) throw new Error("The lab finds no open land away from the spire for two cleared camps");
  return [held, empty].map(({ col, row }) => ({ col, row }));
};
