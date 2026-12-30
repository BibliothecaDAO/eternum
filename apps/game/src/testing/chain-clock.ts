import { setBlockTimestampSource } from "@bibliothecadao/eternum";

import { useBlockTimestampStore } from "@/hooks/store/use-block-timestamp-store";
import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";

export const onChainClock = (seconds: number) => {
  useChainTimeStore.getState().anchor({ timestamp: seconds * 1_000 });
  setBlockTimestampSource(() => seconds);
};

export const onGameSecond = (seconds: number) => {
  onChainClock(seconds);
  const { tick } = useBlockTimestampStore.getState();
  useBlockTimestampStore.setState(
    {
      currentBlockTimestamp: seconds,
      currentDefaultTick: seconds,
      currentArmiesTick: seconds,
      armiesTickTimeRemaining: 1,
      tick,
    },
    true,
  );
};
