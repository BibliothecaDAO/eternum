import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { gloryAmount, type NativeRows } from "@bibliothecadao/eternum/game-client";

export type DayGainsReading = { essence: number | undefined; labor: number | undefined; glory: number | undefined };

const GLORY_MODELS = ["RaceMember"] as const;

export const useGloryHeld = (realm: NativeRows["Structure"] | null): number | undefined => {
  const facts = useNativeFacts(GLORY_MODELS);
  if (!realm) return undefined;
  const member = facts.store.requireOrAbsent("RaceMember", { game_id: realm.game_id, entity_id: realm.entity_id });
  return member.known ? gloryAmount(member.known.glory) : undefined;
};
