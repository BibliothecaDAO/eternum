import { nativeFactModels, type NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";

export type ServedRelicKind = NativeRows["ArmyRelicEffect"]["kind"];
export type ArmyRelicKind = Exclude<ServedRelicKind, "Plunder">;

const isArmyRelicKind = (kind: ServedRelicKind): kind is ArmyRelicKind => kind !== "Plunder";

export const ARMY_RELIC_KINDS: readonly ArmyRelicKind[] =
  nativeFactModels.ArmyRelicEffect.fields.kind.enum.filter(isArmyRelicKind);
