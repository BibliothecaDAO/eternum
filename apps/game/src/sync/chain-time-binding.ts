import { setBlockTimestampSource, setChainProvenTimestampSource } from "@bibliothecadao/eternum";

import { useChainTimeStore } from "@/hooks/store/use-chain-time-store";
import { CHAIN_TIME_DEBUG_STORAGE_KEY, logChainTimeDebug } from "@/utils/chain-time-debug";

const readChainSeconds = (): number | null => {
  const nowMs = useChainTimeStore.getState().nowMs;
  return nowMs === null ? null : Math.floor(nowMs / 1000);
};

/**
 * Binds the client's chain time to the chain-time store, before any game client starts: Herald's hello anchors the
 * store with a confirmed head, and until one arrives there is no chain time to read.
 */
export const bindChainTime = (): void => {
  setBlockTimestampSource(() => useChainTimeStore.getState().getNowSeconds());
  setChainProvenTimestampSource(readChainSeconds);
  logChainTimeDebug("source_bound", {
    source: "herald heads",
    debugStorageKey: CHAIN_TIME_DEBUG_STORAGE_KEY,
  });
};
