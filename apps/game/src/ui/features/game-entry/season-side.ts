import type { AspectId } from "@bibliothecadao/types";

import { aspectOfOrder, type AspectOffer } from "./aspect-offer";

export type SeasonSide = { kind: "kept"; order: number } | { kind: "invited"; offer: AspectOffer };

export const sideAspect = (side: SeasonSide): AspectId =>
  side.kind === "kept" ? aspectOfOrder(side.order) : side.offer.aspect;

export const seasonSide = (keptOrder: number | null, offered: AspectOffer | null): SeasonSide | null => {
  if (keptOrder !== null) return { kind: "kept", order: keptOrder };
  return offered === null ? null : { kind: "invited", offer: offered };
};

export const isRealmElsewhere = (side: SeasonSide | null, realmOrder: number | null): side is SeasonSide =>
  side !== null && realmOrder !== null && sideAspect(side) !== aspectOfOrder(realmOrder);
