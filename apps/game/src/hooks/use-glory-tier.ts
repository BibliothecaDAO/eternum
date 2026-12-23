import type { NativeModelName } from "@bibliothecadao/eternum/game-client";
import type { GloryTier } from "@bibliothecadao/types";

import { useOptionalNativeSelection } from "@/hooks/helpers/use-native-facts";
import { parseFeltAddress } from "@/hooks/use-player-aspect";
import { readGloryTier } from "@/utils/glory-tier";

const GLORY_MODELS: readonly NativeModelName[] = ["AccountGlory"];

export const useGloryTier = (address: string | bigint | null | undefined): GloryTier | undefined =>
  useOptionalNativeSelection<GloryTier | undefined>(
    GLORY_MODELS,
    (store) => readGloryTier(store, parseFeltAddress(address) ?? undefined),
    undefined,
  );
