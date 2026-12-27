import type { RealtimeChatState } from "./types";

export const isRoomShut = (
  { connectionStatus, joinedZoneIds, grantedRooms, leftZoneIds }: RealtimeChatState,
  zoneId: string,
): boolean =>
  connectionStatus === "error" ||
  (connectionStatus === "connected" &&
    !joinedZoneIds.includes(zoneId) &&
    (!grantedRooms.includes(zoneId) || leftZoneIds.includes(zoneId)));
