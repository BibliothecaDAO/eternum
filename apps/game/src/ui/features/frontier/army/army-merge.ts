import type { NativeRows } from "@bibliothecadao/eternum/game-client";

type Progress = NativeRows["ArmyProgress"];

export const explorerTransferPlan = ({
  sourceCount,
  targetCount,
  targetCap,
  sourceProgress,
  targetProgress,
  sourceHasRelics = false,
}: {
  sourceCount: number;
  targetCount: number;
  targetCap: number | null;
  sourceProgress?: Progress;
  targetProgress?: Progress;
  sourceHasRelics?: boolean | null;
}) => {
  const known = sourceProgress !== undefined && targetProgress !== undefined && sourceHasRelics !== null;
  const losesProgress =
    known &&
    (sourceProgress.logistics > targetProgress.logistics ||
      sourceProgress.oath_slots > targetProgress.oath_slots ||
      sourceProgress.oaths !== 0);
  const losesRelics = known && Boolean(sourceHasRelics);
  return {
    known,
    losesProgress,
    losesRelics,
    confirmLoss: known && (losesProgress || losesRelics),
    fullFits: known && targetCap !== null && sourceCount + targetCount <= targetCap,
    partialMax: Math.min(Math.max(0, sourceCount - 1), Math.max(0, (targetCap ?? 0) - targetCount)),
  };
};
