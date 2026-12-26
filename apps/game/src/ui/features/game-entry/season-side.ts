import type { AspectId } from "@bibliothecadao/types";

import { aspectOfOrder, type AspectOffer } from "./aspect-offer";

export type SeasonSide =
  | { kind: "picked"; aspect: AspectId }
  | { kind: "kept"; order: number }
  | { kind: "invited"; offer: AspectOffer };

export const sideAspect = (side: SeasonSide): AspectId => {
  if (side.kind === "picked") return side.aspect;
  return side.kind === "kept" ? aspectOfOrder(side.order) : side.offer.aspect;
};

export const seasonSide = (
  picked: AspectId | null,
  keptOrder: number | null,
  offered: AspectOffer | null,
): SeasonSide | null => {
  const known: SeasonSide[] = [];
  if (keptOrder !== null) known.push({ kind: "kept", order: keptOrder });
  if (offered !== null) known.push({ kind: "invited", offer: offered });
  if (picked === null) return known[0] ?? null;
  return known.find((side) => sideAspect(side) === picked) ?? { kind: "picked", aspect: picked };
};

export const isRealmElsewhere = (side: SeasonSide | null, realmOrder: number | null): side is SeasonSide =>
  side !== null && realmOrder !== null && sideAspect(side) !== aspectOfOrder(realmOrder);
