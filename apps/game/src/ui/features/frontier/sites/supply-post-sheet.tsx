import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { type ChainTick, useTickSelection } from "@/hooks/helpers/use-native-facts";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { words } from "@/ui/design-system/kit/words";
import { canIssueOrders } from "@/utils/can-issue-orders";
import {
  configManager,
  type ExpeditionRules,
  isSupplyPost,
  readExpeditionRules,
  siteDisplayName,
} from "@bibliothecadao/eternum";
import type { NativeFactStore, NativeModelName, NativeRows } from "@bibliothecadao/eternum/game-client";
import { frontierTroopName } from "@bibliothecadao/types";
import { useCallback } from "react";

import { reinforcementSource } from "../army/reinforce-plan";
import { readReinforceRange, REINFORCE_MODELS } from "../army/use-reinforce-order";
import { dayClock } from "../hud/day-clock";
import { useDockArmies } from "../hud/dock-armies";
import { useRealmStores } from "../realm-stores";
import { FRONTIER_STORES, isTroopStore, STORE_KINDS, type StoreKind } from "../stores";
import { useFrameSheet } from "../use-frame-sheet";
import type { MoveAction } from "./move-action";
import type { ReceiptView } from "./site-receipt-screen";
import { type SupplyPostView, supplyPostSheet } from "./supply-post-screen";

const POST_MODELS: readonly NativeModelName[] = ["ExpeditionSite", "TileOccupancy", "Structure"];
const TROOP_STORES = STORE_KINDS.filter(isTroopStore);

export const SupplyPostSheet = ({
  site,
  receipt,
  move,
  onClose,
}: {
  site: NativeRows["ExpeditionSite"];
  receipt: ReceiptView;
  move: MoveAction | null;
  onClose: () => void;
}) => {
  const realm = usePostRealm(site);
  const view: SupplyPostView = {
    site: siteDisplayName(Number(site.entity_id)),
    stock: useRealmStock(realm),
    inRange: useArmiesInRange(realm, Number(site.entity_id)),
    receipt,
    move,
    close: onClose,
  };
  useFrameSheet({ label: words.supplyPost.title, close: onClose, build: (space) => supplyPostSheet(view, space) });
  return null;
};

const usePostRealm = (site: NativeRows["ExpeditionSite"]): NativeRows["Structure"] | null => {
  const address = useGame().account.account?.address;
  const ordersAllowed = useUIStore(canIssueOrders);
  const select = useCallback(
    (store: NativeFactStore, { defaultTick }: ChainTick) => {
      const realm = site.clear && store.get("Structure", { game_id: site.game_id, entity_id: site.clear.home_id });
      if (!realm || !ordersAllowed || !address || BigInt(address) !== realm.owner) return null;
      return isSupplyPost(store, site, realm.entity_id, defaultTick) ? realm : null;
    },
    [address, ordersAllowed, site],
  );
  return useTickSelection(POST_MODELS, select);
};

const useRealmStock = (realm: NativeRows["Structure"] | null): SupplyPostView["stock"] => {
  const now = useCurrentDefaultTick();
  const rules = useGameRules();
  const stores = useRealmStores(realm, rules);
  if (!realm) return null;
  const stockOf = (kind: StoreKind) => ({
    icon: FRONTIER_STORES[kind].icon,
    name: FRONTIER_STORES[kind].word,
    amount: stores?.[kind].amount ?? 0,
  });
  return {
    endsIn: words.supplyPost.endsIn(dayClock(rules, now).secondsLeft),
    troops: TROOP_STORES.map(stockOf),
    wheat: stockOf("wheat"),
  };
};

const useGameRules = (): ExpeditionRules => {
  const { setup } = useGame();
  const rules = readExpeditionRules(setup.store, configManager.getActiveGameId());
  if (!rules) throw new Error("An Outpost stands only in a game with expedition rules");
  return rules;
};

const useArmiesInRange = (realm: NativeRows["Structure"] | null, post: number): SupplyPostView["inRange"] => {
  const { store } = useGame().setup;
  const armies = useDockArmies(realm);
  const selectOnMap = useUIStore((state) => state.selectOnMap);
  const select = useCallback(
    (facts: NativeFactStore, { defaultTick }: ChainTick) =>
      realm &&
      armies
        .filter((army) => reinforcementSource(facts, realm, army.explorerId, defaultTick, post))
        .map((army) => {
          const { plan, range } = readReinforceRange(facts, realm, army, defaultTick);
          return { army, troops: plan ? { now: plan.current, most: plan.current + range.max } : undefined };
        }),
    [armies, post, realm],
  );
  const inRange = useTickSelection(REINFORCE_MODELS, select);
  if (!realm || !inRange) return null;
  return inRange.map(({ army: { explorerId, art, troopsFact }, troops }) => ({
    id: explorerId,
    art,
    name: frontierTroopName(troopsFact.category) ?? words.troops,
    troops,
    reinforce: () => {
      const at = store.entityOccupancy(realm.game_id, explorerId);
      if (at) selectOnMap({ kind: "structure", entityId: post, tile: { col: at.col, row: at.row } });
    },
  }));
};
