import {
  ASPECT_KNIGHT_SKINS,
  aspectSlug,
  aspects,
  orderSlug,
  orderAspect,
  orders,
  troopSkinFor,
  TroopType,
  type AspectId,
  type TroopSkin,
} from "@bibliothecadao/types";

import { iconDefinition, type IconMeaning } from "./icon-meaning";

export interface ArmyFace {
  troop: TroopType;
  order: number | null;
  aspect: AspectId | null;
  skin: TroopSkin | undefined;
}

const ALLEGIANCES: readonly (AspectId | null)[] = [null, ...aspects.map(({ id }) => id)];
const REALM_ORDERS: readonly number[] = orders.filter(({ aspect }) => aspect !== null).map(({ orderId }) => orderId);

const bearsItsOrder = ({ troop, skin }: Pick<ArmyFace, "troop" | "skin">): boolean =>
  troop === TroopType.Knight && skin === undefined;

const plainFaces = (troop: TroopType): ArmyFace[] =>
  bearsItsOrder({ troop, skin: undefined })
    ? [null, ...REALM_ORDERS].map((order) => ({
        troop,
        order,
        aspect: order === null ? null : orderAspect(order),
        skin: undefined,
      }))
    : ALLEGIANCES.map((aspect) => ({ troop, order: null, aspect, skin: undefined }));

const skinnedFaces = (troop: TroopType): ArmyFace[] =>
  ALLEGIANCES.flatMap((aspect) => {
    const skin = troopSkinFor(troop, aspect);
    return skin ? [{ troop, order: null, aspect, skin }] : [];
  });

export const ARMY_FACES: readonly ArmyFace[] = Object.values(TroopType).flatMap((troop) => [
  ...plainFaces(troop),
  ...skinnedFaces(troop),
]);

const allegianceOf = (face: ArmyFace): string => {
  if (bearsItsOrder(face)) return face.order === null ? "none" : orderSlug(face.order);
  if (face.skin && face.troop === TroopType.Knight) {
    const painted = aspects.find(({ id }) => ASPECT_KNIGHT_SKINS[id] === face.skin);
    if (painted) return aspectSlug(painted.id);
  }
  return face.aspect === null ? "none" : aspectSlug(face.aspect);
};

export const armyFaceName = (face: ArmyFace): string =>
  [face.troop, face.skin?.paint ?? "plain", allegianceOf(face)].join("-").toLowerCase();

export const armyFaceMeaning = (face: ArmyFace): IconMeaning => {
  const meaning = `army-${armyFaceName(face)}` as IconMeaning;
  iconDefinition(meaning);
  return meaning;
};
