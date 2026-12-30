import { parsePlayRoute } from "@/play/navigation/play-route";
import { markGameEntryMilestone } from "@/ui/layouts/game-entry-timeline";

export const markSceneRequested = (): void => {
  if (!pageOpenedInAScene()) markGameEntryMilestone("entry-requested");
};

const pageOpenedInAScene = (): boolean => {
  const [opening] = performance.getEntriesByType("navigation");
  return opening !== undefined && parsePlayRoute(new URL(opening.name)) !== null;
};
