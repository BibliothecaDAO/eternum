import { RESOURCE_PRECISION, ResourcesIds, StructureType } from "@bibliothecadao/types";

import { nativeBlitzFinds } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";

type FindGain = { resource: ResourcesIds; perSecond: number };

const flow = (resource: ResourcesIds, rate: number): FindGain => ({ resource, perSecond: rate / RESOURCE_PRECISION });

const mineFlow = (mineKind: number): FindGain => {
  const mine = nativeBlitzFinds.MINE_FLOWS[mineKind - 1];
  if (!mine) throw new Error(`Blitz has no mine of kind ${mineKind}`);
  return flow(mine.resource_type, mine.rate);
};

export const blitzFindGains = ({
  base,
  metadata,
}: Pick<NativeRows["Structure"], "base" | "metadata">): FindGain[] | undefined => {
  if (base.category === StructureType.Mine) return [mineFlow(metadata.mine_kind)];
  if (base.category === StructureType.Camp) return [flow(ResourcesIds.Labor, nativeBlitzFinds.CAMP_LABOR_RATE)];
  return undefined;
};
