import { aspectName, aspects, troopSkinFor, TroopType, type AspectId, type TroopSkin } from "@bibliothecadao/types";

import { iconDefinition, type IconMeaning } from "./icon-meaning";

export interface ArmyFace {
  troop: TroopType;
  aspect: AspectId | null;
  skin: TroopSkin | undefined;
}

const ALLEGIANCES: readonly (AspectId | null)[] = [null, ...aspects.map(({ id }) => id)];

export const ARMY_FACES: readonly ArmyFace[] = Object.values(TroopType).flatMap((troop) =>
  ALLEGIANCES.flatMap((aspect) => {
    const skin = troopSkinFor(troop, aspect);
    return [undefined, ...(skin ? [skin] : [])].map((worn) => ({ troop, aspect, skin: worn }));
  }),
);

export const armyFaceName = ({ troop, aspect, skin }: ArmyFace): string =>
  [troop, skin?.paint ?? "plain", aspect === null ? "none" : aspectName(aspect)].join("-").toLowerCase();

export const isArmyFace = (icon: IconMeaning): boolean => iconDefinition(icon).army !== undefined;

export const armyFaceMeaning = (face: ArmyFace): IconMeaning => {
  const meaning = `army-${armyFaceName(face)}` as IconMeaning;
  iconDefinition(meaning);
  return meaning;
};
