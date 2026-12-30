import type { GameModeId } from "@/config/game-modes";
import { aspectChatRoom, aspects, GLOBAL_CHAT_CHANNEL_ID, parseAspectChatRoom } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";

/** A room the chat shows as a tab beside Messages: its zone on the chat server and its tab's word. */
export interface ChatRoom {
  zoneId: string;
  label: string;
}

export const GLOBAL_ROOM: ChatRoom = {
  zoneId: GLOBAL_CHAT_CHANNEL_ID,
  get label() {
    return words.chat.globalRoom;
  },
};

/**
 * The modes whose games show their own room beside Global. None for now (owner, 28 October 2026: "we can cut the per
 * game rooms indeed I think for now, we might bring them back for blitz though or only show them in blitz"): adding
 * "blitz" here shows a Blitz game's room as a Game tab, and joins it, in Blitz only.
 */
const GAME_ROOM_MODES: readonly GameModeId[] = [];

/** The rooms a player has where they stand: Global everywhere, and a game's own room where its mode keeps one. */
export const chatRooms = (game: { zoneId: string; mode: GameModeId } | null): ChatRoom[] => [
  GLOBAL_ROOM,
  ...(game && GAME_ROOM_MODES.includes(game.mode) ? [{ zoneId: game.zoneId, label: words.chat.gameRoom }] : []),
];

export const aspectRooms = (granted: readonly string[]): ChatRoom[] =>
  granted.flatMap((zoneId) => {
    const aspect = aspects.find(({ id }) => id === parseAspectChatRoom(zoneId)?.aspect);
    return aspect ? [{ zoneId, label: aspect.name }] : [];
  });

export const gameAspectRooms = (granted: readonly string[], game: { chainId: string; gameId: number }): ChatRoom[] =>
  aspectRooms(granted).filter(
    ({ zoneId }) => aspectChatRoom(game.chainId, game.gameId, parseAspectChatRoom(zoneId)!.aspect) === zoneId,
  );

export const newestAspectRoom = (granted: readonly string[]): ChatRoom[] =>
  aspectRooms(granted)
    .toSorted((one, other) => parseAspectChatRoom(other.zoneId)!.gameId - parseAspectChatRoom(one.zoneId)!.gameId)
    .slice(0, 1);
