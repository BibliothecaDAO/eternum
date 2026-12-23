import type { GameClient } from "@bibliothecadao/eternum";
import { getLayeredAttackDistance, type HexPosition } from "@bibliothecadao/types";

const KEPT_CLEAR_TILES = 2;

type World = {
  gameId: number;
  projection: Pick<GameClient["projection"], "getStructures" | "getArmies">;
  setup: { store: Pick<GameClient["setup"]["store"], "inGame" | "require"> };
};

export function keepsClearOfPeople(
  { gameId, projection, setup: { store } }: World,
  loadPlayers: ReadonlySet<bigint>,
  alt: boolean,
): (hex: HexPosition) => boolean {
  const isPersons = (home: bigint) => {
    if (home === 0n) return false;
    const { owner } = store.require("Structure", { game_id: gameId, entity_id: home });
    return owner !== 0n && !loadPlayers.has(owner);
  };
  const guardedByPeople = new Set(
    [...store.inGame("GarrisonSlot", gameId)].filter(({ home }) => isPersons(home)).map((slot) => slot.structure_id),
  );
  const theirs = [
    ...projection
      .getStructures(alt)
      .filter(({ entityId }) => isPersons(BigInt(entityId)) || guardedByPeople.has(BigInt(entityId))),
    ...projection
      .getArmies(alt)
      .filter(({ entityId }) =>
        isPersons(store.require("ExplorerTroops", { game_id: gameId, explorer_id: BigInt(entityId) }).owner),
      ),
  ].map(({ hexCoords }) => hexCoords);
  return (hex) =>
    theirs.every((held) => getLayeredAttackDistance({ ...hex, alt }, { ...held, alt }) > KEPT_CLEAR_TILES);
}
