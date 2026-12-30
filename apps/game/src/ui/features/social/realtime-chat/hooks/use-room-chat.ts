import { useEffect } from "react";

import { isRoomShut } from "../model/room-standing";
import { nextHistoryCursor } from "../model/store";
import type { WorldChatMessage } from "../model/types";
import {
  useRealtimeChatActions,
  useRealtimeChatSelector,
  useRealtimeWorldZone,
  useWorldChatControls,
} from "./use-realtime-chat";
import { useTimeoutLeft } from "./use-timeout-left";

const NO_MESSAGES: WorldChatMessage[] = [];

export const useRoomChat = (zoneId: string | undefined) => {
  const actions = useRealtimeChatActions();
  const joined = useRealtimeChatSelector((state) => zoneId !== undefined && state.joinedZoneIds.includes(zoneId));
  const reconnecting = useRealtimeChatSelector((state) => state.connectionStatus === "reconnecting");
  const muted = useRealtimeChatSelector((state) => state.blockList?.blocked ?? null);
  const readOnly = useRealtimeChatSelector((state) => state.readOnlyZoneIds.includes(zoneId ?? ""));
  const refusal = useRealtimeChatSelector((state) => state.roomRefusals[zoneId ?? ""]);
  const { zone, isActive } = useRealtimeWorldZone(zoneId);
  const { sendMessage, loadHistory, markAsRead } = useWorldChatControls(zoneId);
  const timeoutLeft = useTimeoutLeft();
  const shut = useRealtimeChatSelector((state) => isRoomShut(state, zoneId ?? ""));
  const hasLines = zone?.lastFetchedCursor !== undefined;
  const isAnotherRoomAsked = useRealtimeChatSelector(
    ({ view }) => view.kind === "room" && view.zoneId !== null && view.zoneId !== zoneId,
  );

  useEffect(() => {
    if (zoneId && !isAnotherRoomAsked) actions.showRoom(zoneId);
  }, [actions, zoneId, isAnotherRoomAsked]);

  useEffect(() => {
    if (isActive && zoneId) markAsRead();
  }, [isActive, markAsRead, zoneId]);

  return {
    zone,
    messages: zone?.messages ?? NO_MESSAGES,
    joined,
    hasLines,
    shut,
    reconnecting,
    muted,
    readOnly,
    refusal,
    timeoutLeft,
    olderCursor: nextHistoryCursor(zone),
    sendMessage,
    loadHistory,
  };
};
