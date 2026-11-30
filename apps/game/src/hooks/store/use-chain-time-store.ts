import { create } from "zustand";

import { logChainTimeDebug } from "@/utils/chain-time-debug";

type ProviderHeartbeat = {
  timestamp: number;
  blockNumber?: number;
  source?: string;
};

interface ChainTimeState {
  nowMs: number | null;
  setHeartbeat: (heartbeat: ProviderHeartbeat) => void;
  /** Anchors a new game's chain time at its first confirmed head, replacing the previous game's without ratcheting. */
  anchor: (heartbeat: ProviderHeartbeat) => void;
  getNowMs: () => number;
  getNowSeconds: () => number;
}

const heartbeatLog = (heartbeat: ProviderHeartbeat, nowMs: number | null) => ({
  heartbeatTimestampMs: heartbeat.timestamp,
  heartbeatBlockNumber: heartbeat.blockNumber ?? null,
  heartbeatSource: heartbeat.source ?? "unknown",
  previousNowMs: nowMs,
});

const isNewerHead = (nowMs: number | null, heartbeat: ProviderHeartbeat) =>
  nowMs === null || heartbeat.timestamp > nowMs;

export const useChainTimeStore = create<ChainTimeState>((set, get) => ({
  nowMs: null,
  setHeartbeat: (heartbeat: ProviderHeartbeat) =>
    set((state) => {
      if (!isNewerHead(state.nowMs, heartbeat)) {
        logChainTimeDebug("heartbeat_not_newer", heartbeatLog(heartbeat, state.nowMs));
        return state;
      }
      logChainTimeDebug("heartbeat_applied", heartbeatLog(heartbeat, state.nowMs));
      return { nowMs: heartbeat.timestamp };
    }),
  anchor: (heartbeat: ProviderHeartbeat) => {
    logChainTimeDebug("heartbeat_anchored", heartbeatLog(heartbeat, get().nowMs));
    set({ nowMs: heartbeat.timestamp });
  },
  getNowMs: () => {
    const nowMs = get().nowMs;
    if (nowMs === null) throw new Error("Chain time is not known yet: no confirmed head has anchored it");
    return nowMs;
  },
  getNowSeconds: () => Math.floor(get().getNowMs() / 1000),
}));
