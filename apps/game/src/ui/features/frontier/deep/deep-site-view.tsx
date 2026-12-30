import { useOptionalNativeSelection } from "@/hooks/helpers/use-native-facts";
import { configManager } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { useState } from "react";

import { readPickEffectBase } from "../pick-effect-text";
import { useFrameSheet } from "../use-frame-sheet";
import type { DeepSiteProps } from "./deep-site-props";
import { deepSiteName, deepSiteScreen } from "./deep-site-screen";
import { useDeepTransfer } from "./use-deep-transfer";

const OATH_MODELS = ["GameRegistry", "SliceRules"] as const;

const readOathBase = (store: NativeFactStore) => {
  const { staminaPerSecond, clockScale } = readPickEffectBase(store, configManager.getActiveGameId());
  return { staminaPerSecond, clockScale };
};

export const DeepSiteView = (props: DeepSiteProps) => {
  const { site, order, onClose } = props;
  const [isGuarding, setGuarding] = useState(false);
  const orders = typeof order === "object" && order.kind === "guard" ? order : undefined;
  const { picked, pick } = useDeepTransfer(orders, order === "syncing" || order === "settling");
  const oathBase = useOptionalNativeSelection(OATH_MODELS, readOathBase, undefined);
  useFrameSheet({
    label: deepSiteName(site),
    size: "tall",
    close: onClose,
    build: (space) =>
      deepSiteScreen({ ...props, picked, pick, oathBase, guarding: { on: isGuarding, change: setGuarding } }, space),
  });
  return null;
};
