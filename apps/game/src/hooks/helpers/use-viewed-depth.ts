import { cameraLayer, configManager } from "@bibliothecadao/eternum";
import type { MapLayer } from "@bibliothecadao/types";
import { useNativeFacts } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useExpeditionRules } from "@/ui/features/frontier/frontier-home";

const DEEP_RULE_MODELS = ["DeepRules"] as const;

export const useViewedDepth = (): MapLayer | null => {
  const rules = useExpeditionRules();
  const deepFacts = useNativeFacts(DEEP_RULE_MODELS);
  return useUIStore((state) => {
    if (state.mapLayer) return null;
    const hex = state.cameraTargetHex ? { ...state.cameraTargetHex, alt: state.mapLayer } : null;
    return cameraLayer(rules, deepFacts.store, configManager.getActiveGameId(), hex);
  });
};
