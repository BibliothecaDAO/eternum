import type { NativeFactStore, NativeModelName } from "@bibliothecadao/eternum/game-client";
import { type GloryTier, gloryTierOf } from "@bibliothecadao/types";

import { useOptionalNativeSelection } from "@/hooks/helpers/use-native-facts";
import { parseFeltAddress } from "@/hooks/use-player-aspect";

const GLORY_MODELS: readonly NativeModelName[] = ["AccountGlory"];

export const readGloryTier = (
  store: NativeFactStore,
  address: string | bigint | null | undefined,
): GloryTier | undefined => {
  const account = parseFeltAddress(address);
  return account === null ? undefined : gloryTierOf(store.get("AccountGlory", { account })?.won);
};

export const useGloryTier = (address: string | bigint | null | undefined): GloryTier | undefined =>
  useOptionalNativeSelection<GloryTier | undefined>(GLORY_MODELS, (store) => readGloryTier(store, address), undefined);

export const watchGloryTiers = (store: NativeFactStore, onChange: () => void): (() => void) =>
  store.subscribe((changes) => {
    const moved = changes.some(
      (change) =>
        change.model === "AccountGlory" && gloryTierOf(change.previous?.won) !== gloryTierOf(change.current?.won),
    );
    if (moved) onChange();
  });
