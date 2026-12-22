import { useGameModeConfig } from "@/config/game-modes/use-game-mode-config";
import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeFacts, useNativeSelection } from "@/hooks/helpers/use-native-facts";
import { type LordsReading, useLordsBalance } from "@/shell/value/use-lords-balance";
import { usePayer } from "@/shell/value/use-payer";
import { type HomeKind, isWonderPainting, realmSkinPainting } from "@/ui/design-system/home-icons";
import { reasonLine } from "@/ui/design-system/kit/reasons";
import { useRealmLevelUp } from "@/ui/modules/entity-details/hooks/use-realm-level-up";
import { configManager, realmAspect, REALM_SKIN_MODELS } from "@bibliothecadao/eternum";
import { type NativeFactStore, type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import { rankName } from "@bibliothecadao/types";
import { useCallback } from "react";

import { useGoToFrontierPlace } from "../frontier-home";
import type { RealmRankUp } from "../hud/realm-card";
import { castleUpgradeRefusal } from "../upgrade/castle-upgrade";
import { ACCOUNT_ITEM_MODELS, readRealmBag, type RealmBag } from "../value/shop-items";
import type { RealmCardFacts } from "./realm-card-view";

type RealmFacts = Omit<
  RealmCardFacts,
  "sealed" | "stores" | "fragments" | "openStore" | "storeCard" | "onStore" | "onShop" | "onClose"
>;

const useRealmFace = (realm: NativeRows["Structure"] | null) => {
  const facts = useNativeFacts(REALM_SKIN_MODELS);
  const { structure } = useGameModeConfig();
  if (!realm) return null;
  const painting = realmSkinPainting(facts.store, realm);
  const kind: HomeKind = isWonderPainting(painting) ? painting : "realm";
  return {
    name: structure.getName(realm).name,
    kind,
    painting,
    aspect: realmAspect(facts.store, realm) ?? undefined,
  };
};

export const useRealmCardFacts = (
  realm: NativeRows["Structure"] | null,
  own: NativeRows["Structure"] | null,
  isMapView: boolean,
): RealmFacts | null => {
  const face = useRealmFace(realm);
  const goToPlace = useGoToFrontierPlace(realm);
  const lords = useWalletLords();
  const rankUp = useRankUp(own);
  const bag = useRealmBag(own);
  if (!realm || !face) return null;
  return {
    ...face,
    level: realm.base.level,
    orderId: realm.metadata.order,
    lords: own ? lords : null,
    bag,
    rankUp,
    onHome: isMapView ? () => goToPlace(false) : undefined,
  };
};

const useRankUp = (own: NativeRows["Structure"] | null): RealmRankUp | undefined => {
  const { setup } = useGame();
  const tick = useCurrentDefaultTick();
  const levelUp = useRealmLevelUp(own ? safeInteger(own.entity_id) : null);
  if (!own || !levelUp || levelUp.mode === "max") return undefined;
  const refusal = castleUpgradeRefusal(setup.store, own, levelUp, tick);
  return {
    name: rankName(levelUp.nextLevel),
    need: refusal?.reason.kind === "short" ? { of: refusal.reason.of, amount: refusal.reason.need } : undefined,
    refusal: refusal && reasonLine(refusal.reason),
    sending: levelUp.loading,
    onUpgrade: levelUp.ready || levelUp.loading ? levelUp.run : undefined,
  };
};

const REALM_BAG_MODELS = [...ACCOUNT_ITEM_MODELS, "Seal"] as const;

const useRealmBag = (own: NativeRows["Structure"] | null): RealmBag | undefined => {
  const owner = own?.owner;
  const select = useCallback(
    (store: NativeFactStore) =>
      owner === undefined ? undefined : readRealmBag(store, configManager.getActiveGameId(), owner),
    [owner],
  );
  return useNativeSelection(REALM_BAG_MODELS, select);
};

const useWalletLords = (): LordsReading | null => {
  const { payer, failed } = usePayer();
  const { reading } = useLordsBalance(payer ?? null);
  if (failed) return "failed";
  if (payer === undefined) return "reading";
  return reading;
};
