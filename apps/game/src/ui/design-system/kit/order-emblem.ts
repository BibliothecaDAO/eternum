import { realmOrderAspect } from "@bibliothecadao/eternum";
import { catalogOrder, type AspectId } from "@bibliothecadao/types";
import { type IconMeaning, orderMeaning } from "@/ui/design-system/icon-meaning";

type RealmAllegiance = { aspect: AspectId; order: { name: string; crest: IconMeaning } | undefined };

export const realmAllegiance = (orderId: number | undefined, homeAspect?: AspectId | null): RealmAllegiance | null => {
  const aspect = realmOrderAspect(orderId, homeAspect);
  if (aspect === null) {
    if (import.meta.env.DEV) console.error("realm_without_aspect", { order: orderId ?? null });
    return null;
  }
  return {
    aspect,
    order: orderId ? { name: catalogOrder(orderId).fullOrderName, crest: orderMeaning(orderId) } : undefined,
  };
};
