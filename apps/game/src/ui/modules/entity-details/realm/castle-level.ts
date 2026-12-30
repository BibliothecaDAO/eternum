import { formatCount, formatExact } from "@bibliothecadao/types";
import { buildablePlotCount, configManager } from "@bibliothecadao/eternum";
import { words } from "@/ui/design-system/kit/words";

const castleLevelGains = (level: number) => ({
  plots: buildablePlotCount(level),
  deploymentCap: configManager.getDeploymentCap(level),
});

/** One line per level: "18 buildable plots · 4 armies of up to 9,000 strength". */
export const describeCastleLevel = (level: number): string => {
  const { plots, deploymentCap } = castleLevelGains(level);
  return `${formatCount(plots, words.count.buildablePlot)} · armies of up to ${formatExact(deploymentCap)} strength`;
};
