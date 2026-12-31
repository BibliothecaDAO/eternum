import { useGame } from "@/hooks/context/game-context";
import { useCurrentDefaultTick } from "@/hooks/helpers/use-block-timestamp";
import { useQuery } from "@/hooks/helpers/use-query";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useAllInFlight } from "@/hooks/store/use-actions-in-flight";
import type { Fix } from "@/ui/design-system/kit/refusal";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import { type NativeRows, safeInteger } from "@bibliothecadao/eternum/game-client";
import { BUILDINGS_CENTER, type TroopType } from "@bibliothecadao/types";

import { useGoToFrontierPlace } from "../frontier-home";
import { realmPerHour } from "../hud/army-order";
import { FRONTIER_STORES } from "../stores";
import type { PerHour } from "./research-reason";
import type { Need, TreeNode } from "./research-tree";
import { researchKey, sendResearch } from "./send-research";

export const useResearchActions = (realm: NativeRows["Structure"], openNode: (key: string) => void) => {
  const { setup, account } = useGame();
  const { isRealmView } = useQuery();
  const goToPlace = useGoToFrontierPlace(realm);
  const researching = useAllInFlight("research");
  const tick = useCurrentDefaultTick();

  const perHour: PerHour = (kind) =>
    realmPerHour(setup.store, safeInteger(realm.entity_id), FRONTIER_STORES[kind].resource, tick);

  const sending = (node: TreeNode) => researching.has(researchKey(realm, node.row));

  const research = async (node: TreeNode, troop: TroopType | null) => {
    try {
      await sendResearch(setup.systemCalls, account.account, realm, node.row, troop, () => undefined);
    } catch (error) {
      toast.failed(error, words.researchTree.sendFailed);
    }
  };

  const openCastle = () => {
    if (!isRealmView) goToPlace(false);
    useUIStore.getState().setSelectedBuildingHex({
      structureId: safeInteger(realm.entity_id),
      innerCol: BUILDINGS_CENTER[0],
      innerRow: BUILDINGS_CENTER[1],
    });
  };

  const fixFor = (need: Need, node: TreeNode, nodes: readonly TreeNode[]): Fix | undefined => {
    switch (need.kind) {
      case "essence":
        return undefined;
      case "castle":
        return { icon: "realm", word: words.researchTree.levelUpCastle, onFix: openCastle };
      case "node": {
        const opener = nodes.find((candidate) => candidate.leadsTo.includes(node.key));
        return opener && { icon: need.icon, word: opener.name, onFix: () => openNode(opener.key) };
      }
    }
  };

  return { sending, research, fixFor, perHour };
};
