import { useGame } from "@/hooks/context/game-context";
import { useAllInFlight } from "@/hooks/store/use-actions-in-flight";
import type { Fix } from "@/ui/design-system/kit/refusal";
import { words } from "@/ui/design-system/kit/words";
import { toast } from "@/ui/features/event-feed/notify";
import type { NativeRows } from "@bibliothecadao/eternum/game-client";

import { useGoToFrontierPlace } from "../frontier-home";
import type { Need, TreeNode } from "./research-tree";
import { researchKey, sendResearch } from "./send-research";

export const useResearchActions = (realm: NativeRows["Structure"], openNode: (key: string) => void) => {
  const { setup, account } = useGame();
  const goToPlace = useGoToFrontierPlace(realm);
  const researching = useAllInFlight("research");

  const sending = (node: TreeNode) => researching.has(researchKey(realm, node.row));

  const research = async (node: TreeNode) => {
    try {
      await sendResearch(setup.systemCalls, account.account, realm, node.row, () => undefined);
    } catch (error) {
      toast.failed(error, words.researchTree.sendFailed);
    }
  };

  /**
   * The step that clears a need: the board for a building or the castle, the gate's node. A price held short of has
   * none: its line says what is missing, and the top bar what is held.
   */
  const fixFor = (need: Need, node: TreeNode, nodes: readonly TreeNode[]): Fix | undefined => {
    switch (need.kind) {
      case "essence":
      case "labor":
        return undefined;
      case "level":
        return { icon: "realm", word: words.researchTree.levelUpCastle, onFix: () => goToPlace(false) };
      case "stands":
        return { icon: need.icon, word: words.researchTree.build(need.building), onFix: () => goToPlace(false) };
      case "store":
        return { icon: "realm", word: words.researchTree.levelUpCastle, onFix: () => goToPlace(false) };
      case "tier": {
        const opener = nodes.find((candidate) => candidate.leadsTo.includes(node.key));
        return opener && { icon: need.icon, word: opener.name, onFix: () => openNode(opener.key) };
      }
    }
  };

  return { sending, research, fixFor };
};
