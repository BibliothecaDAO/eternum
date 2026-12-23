import { expeditionDepth, type ExpeditionRules, type GameClient } from "@bibliothecadao/eternum";
import { isStandingStructure } from "@bibliothecadao/eternum/game-sync";
import { getLayeredAttackDistance, type HexPosition } from "@bibliothecadao/types";

const KEPT_CLEAR_TILES = 2;
const MONSTERS = 0n;
const NOBODY = 0n;

type World = {
  gameId: number;
  projection: Pick<GameClient["projection"], "getStructures" | "getArmies">;
  setup: { store: Pick<GameClient["setup"]["store"], "inGame" | "get" | "require"> };
};

export const knowsEveryOwner = (world: World): boolean =>
  [false, true].every((alt) =>
    heldPlaces(world, alt).every(({ homes }) => homes.every((home) => isKnown(world, home))),
  );

export function placesOfPeople(world: World, loadPlayers: ReadonlySet<bigint>, alt: boolean): HexPosition[] {
  const isPersons = (home: bigint) => {
    if (home === MONSTERS) return false;
    const { owner } = world.setup.store.require("Structure", { game_id: world.gameId, entity_id: home });
    return owner !== NOBODY && !loadPlayers.has(owner);
  };
  return heldPlaces(world, alt)
    .filter(({ homes }) => homes.some(isPersons))
    .map(({ hexCoords }) => hexCoords);
}

function heldPlaces({ gameId, projection, setup: { store } }: World, alt: boolean) {
  const garrisons = [...store.inGame("GarrisonSlot", gameId)];
  const structures = projection
    .getStructures(alt)
    .filter(isStandingStructure)
    .map(({ entityId, hexCoords }) => ({
      hexCoords,
      homes: [
        BigInt(entityId),
        ...garrisons.filter((slot) => slot.structure_id === BigInt(entityId)).map(({ home }) => home),
      ],
    }));
  const armies = projection.getArmies(alt).map(({ entityId, hexCoords }) => ({
    hexCoords,
    homes: [store.require("ExplorerTroops", { game_id: gameId, explorer_id: BigInt(entityId) }).owner],
  }));
  return [...structures, ...armies];
}

const isKnown = ({ gameId, setup: { store } }: World, home: bigint): boolean =>
  home === MONSTERS || store.get("Structure", { game_id: gameId, entity_id: home }) !== undefined;

export const isClearOf = (places: readonly HexPosition[], alt: boolean, hex: HexPosition): boolean =>
  places.every((held) => getLayeredAttackDistance({ ...hex, alt }, { ...held, alt }) > KEPT_CLEAR_TILES);

export const isLevelFree = (
  places: readonly HexPosition[],
  rules: Pick<ExpeditionRules, "spacing">,
  depth: number,
): boolean => places.every(({ row }) => expeditionDepth(rules, { y: row }) !== depth);
