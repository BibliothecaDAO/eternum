import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useNativeRevision } from "@/hooks/helpers/use-native-facts";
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
import type { NativeRows } from "@bibliothecadao/eternum/game-client";
import { frontierTroopName } from "@bibliothecadao/types";

import { reinforcementSource } from "../army/reinforce-plan";
import { readReinforceRange, REINFORCE_MODELS } from "../army/use-reinforce-order";
import { dayClock } from "../hud/day-clock";
import { type DockArmy, useDockArmies } from "../hud/dock-armies";
import { useRealmStores } from "../realm-stores";
import { FRONTIER_STORES, isTroopStore, STORE_KINDS, type StoreKind } from "../stores";
import { useFrameSheet } from "../use-frame-sheet";
import type { ReceiptView } from "./site-receipt-screen";
import { type SupplyPostView, supplyPostSheet } from "./supply-post-screen";

const TROOP_STORES = STORE_KINDS.filter(isTroopStore);

export const SupplyPostSheet = ({
  site,
  receipt,
  onClose,
}: {
  site: NativeRows["ExpeditionSite"];
  receipt: ReceiptView;
  onClose: () => void;
}) => {
  const realm = usePostRealm(site);
  const view: SupplyPostView = {
    site: siteDisplayName(Number(site.entity_id)),
    stock: useRealmStock(realm),
    inRange: useArmiesInRange(realm, Number(site.entity_id)),
    receipt,
    close: onClose,
  };
  useFrameSheet({ label: words.supplyPost.title, close: onClose, build: (space) => supplyPostSheet(view, space) });
  return null;
};

const usePostRealm = (site: NativeRows["ExpeditionSite"]): NativeRows["Structure"] | null => {
  const { setup, account } = useGame();
  const now = useCurrentDefaultTick();
  useNativeRevision(["ExpeditionSite", "TileOccupancy", "Structure"]);
  const ordersAllowed = useUIStore(canIssueOrders);
  const realm = site.clear && setup.store.get("Structure", { game_id: site.game_id, entity_id: site.clear.home_id });
  const address = account.account?.address;
  if (!realm || !ordersAllowed || !address || BigInt(address) !== realm.owner) return null;
  return isSupplyPost(setup.store, site, realm.entity_id, now) ? realm : null;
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
  const { setup } = useGame();
  const now = useCurrentDefaultTick();
  const armies = useDockArmies(realm);
  const selectOnMap = useUIStore((state) => state.selectOnMap);
  useNativeRevision(REINFORCE_MODELS);
  if (!realm) return null;
  const inRange = (army: DockArmy) => {
    const { explorerId, art, troopsFact } = army;
    const { plan, range } = readReinforceRange(setup.store, realm, army, now);
    return {
      id: explorerId,
      art,
      name: frontierTroopName(troopsFact.category) ?? words.troops,
      troops: plan ? { now: plan.current, most: plan.current + range.max } : undefined,
      reinforce: () => {
        const at = setup.store.entityOccupancy(realm.game_id, explorerId);
        if (at) selectOnMap({ kind: "structure", entityId: post, tile: { col: at.col, row: at.row } });
      },
    };
  };
  return armies.filter((army) => reinforcementSource(setup.store, realm, army.explorerId, now, post)).map(inRange);
};
