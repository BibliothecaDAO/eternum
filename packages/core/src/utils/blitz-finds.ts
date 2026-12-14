import { RESOURCE_PRECISION, ResourcesIds, StructureType } from "@bibliothecadao/types";

import { nativeBlitzFinds } from "../../../../contracts/l3/world-native/schema/balance.gen";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";

type FindGain = ({ resource: ResourcesIds; amount: number } | { resource: ResourcesIds; perSecond: number }) & {
  firstCapture?: true;
};

const pile = (rows: readonly { resource_type: number; amount: number }[]): FindGain[] =>
  rows.map(({ resource_type, amount }) => ({ resource: resource_type, amount: amount / RESOURCE_PRECISION }));

const flow = (resource: ResourcesIds, rate: number): FindGain => ({ resource, perSecond: rate / RESOURCE_PRECISION });

const mineFlow = (mineKind: number): FindGain => {
  const mine = nativeBlitzFinds.MINE_FLOWS[mineKind - 1];
  if (!mine) throw new Error(`Blitz has no mine of kind ${mineKind}`);
  return flow(mine.resource_type, mine.rate);
};

const campGains = (): FindGain[] => [
  flow(ResourcesIds.Labor, nativeBlitzFinds.CAMP_LABOR_RATE),
  ...pile(nativeBlitzFinds.CAMP_PILE).map((gain) => ({ ...gain, firstCapture: true as const })),
];

export const blitzFindGains = ({
  base,
  metadata,
}: Pick<NativeRows["Structure"], "base" | "metadata">): FindGain[] | undefined => {
  if (base.category === StructureType.Mine) return [mineFlow(metadata.mine_kind)];
  if (base.category === StructureType.Camp) return campGains();
  if (base.category === StructureType.Beasts) return pile(nativeBlitzFinds.LAIR_PILE);
  return undefined;
};
