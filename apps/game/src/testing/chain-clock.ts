import { setBlockTimestampSource } from "@bibliothecadao/eternum";

import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";

export const onChainClock = (seconds: number) => {
  useChainTimeStore.getState().anchor({ timestamp: seconds * 1_000 });
  setBlockTimestampSource(() => seconds);
};
