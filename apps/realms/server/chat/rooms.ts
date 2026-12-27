import { BLITZ_SLOT_NAME_PATTERN, normalizeStarknetAddress } from "@realms-world/identity";
import { readHerald } from "@bibliothecadao/eternum/game-client";
import type { HeraldGameDirectoryEntry } from "@bibliothecadao/eternum/game-sync";
import { aspectChatRoom, aspects, GLOBAL_CHAT_CHANNEL_ID, parseAspectChatRoom } from "@bibliothecadao/types";

import { aspectOnShard } from "../account-aspect";
import { directoryShard, whileAwaited, type DirectoryShard } from "../directory";
import type { IdentityEnv } from "../env";

export type ChatRoomId =
  | typeof GLOBAL_CHAT_CHANNEL_ID
  | `game:${string}:${number}`
  | `slot:${string}`
  | `aspect:${string}:${number}:${number}`;

export const slotRoomKey = (room: string) => {
  const match = /^slot:(0x[0-9a-f]{1,64}):([^:]+)$/.exec(room);
  return match && BigInt(match[1]!) > 0n && BLITZ_SLOT_NAME_PATTERN.test(match[2]!)
    ? { chainId: normalizeStarknetAddress(match[1]!), name: match[2]! }
    : null;
};

const GAME_ROOM = /^game:(0x[0-9a-f]{1,64}):([1-9][0-9]{0,9})$/;
const isAspectRoom = (value: string) => aspects.some(({ id }) => id === parseAspectChatRoom(value)?.aspect);

export const parseChatRoom = (value: unknown): ChatRoomId | null => {
  if (value === GLOBAL_CHAT_CHANNEL_ID) return GLOBAL_CHAT_CHANNEL_ID;
  if (typeof value !== "string") return null;
  const slot = slotRoomKey(value);
  if (slot) return `slot:${slot.chainId}:${slot.name}`;
  return GAME_ROOM.test(value) || isAspectRoom(value) ? (value as ChatRoomId) : null;
};

const gameRoomOf = (chainId: string, gameId: number): ChatRoomId => `game:${chainId}:${gameId}`;

export interface GameRooms {
  rooms: ChatRoomId[];
  isUnread: boolean;
}

const UNREAD: GameRooms = { rooms: [], isUnread: true };

const together = (reads: GameRooms[]): GameRooms => ({
  rooms: [...new Set(reads.flatMap(({ rooms }) => rooms))],
  isUnread: reads.some(({ isUnread }) => isUnread),
});

export const gameRoomsOf = async (db: D1Database, realmsId: string): Promise<GameRooms> => {
  const [{ results: accounts }, shard] = await Promise.all([
    db
      .prepare('SELECT "address" FROM "realms_accounts" WHERE "realmsId" = ?')
      .bind(realmsId)
      .all<{ address: string }>(),
    directoryShard(db),
  ]);
  if (!shard) return together([]);
  return together(await Promise.all(accounts.map(({ address }) => accountRoomsOf(shard, address))));
};

const accountRoomsOf = async (shard: DirectoryShard, account: string): Promise<GameRooms> => {
  try {
    const directory = await readHerald(shard.url, "directory", { player: account }, whileAwaited(fetch));
    const open = directory.games.filter(isOpen);
    const blitz = open
      .filter((game) => game.mode === "blitz" && Boolean(game.player_state?.registered || game.player_state?.settled))
      .map((game) => gameRoomOf(shard.chainId, game.game_id));
    const aspectRooms = await Promise.all(
      open.filter((game) => game.mode === "frontier").map((game) => aspectRoomOf(shard, game.game_id, account)),
    );
    return together([{ rooms: blitz, isUnread: false }, ...aspectRooms]);
  } catch (error) {
    console.error("chat_membership_unavailable", shard.url, error);
    return UNREAD;
  }
};

const isOpen = (game: HeraldGameDirectoryEntry) => game.status === "Registration" || game.status === "Live";

export const openRooms = async (
  env: Pick<IdentityEnv, "DB" | "LAUNCH">,
): Promise<{ id: ChatRoomId; name: string }[]> => {
  const [games, slots] = await Promise.all([openGameRooms(env.DB), slotRooms(env.LAUNCH)]);
  return [{ id: GLOBAL_CHAT_CHANNEL_ID, name: "Global" }, ...games, ...slots];
};

const openGameRooms = async (db: D1Database): Promise<{ id: ChatRoomId; name: string }[]> => {
  const shard = await directoryShard(db);
  if (!shard) return [];
  const { games } = await readHerald(shard.url, "directory", {});
  return games.filter(isOpen).flatMap((game) =>
    game.mode === "frontier"
      ? aspects.map(({ id, name }) => ({
          id: aspectChatRoom(shard.chainId, game.game_id, id),
          name: `${name}, ${game.name}`,
        }))
      : [{ id: gameRoomOf(shard.chainId, game.game_id), name: game.name }],
  );
};

const slotRooms = async (launch: IdentityEnv["LAUNCH"]): Promise<{ id: ChatRoomId; name: string }[]> => {
  const response = await launch.fetch("https://launch/api/slots", {
    signal: AbortSignal.timeout(5_000),
    redirect: "manual",
  });
  if (!response.ok) throw new Error(`Slot directory answered ${response.status}`);
  const { slots } = (await response.json()) as { slots: { chainId: string; name: string }[] };
  return slots.flatMap(({ chainId, name }) => {
    const id = parseChatRoom(`slot:${chainId}:${name}`);
    return id ? [{ id, name }] : [];
  });
};

const aspectRoomOf = async (shard: DirectoryShard, gameId: number, account: string): Promise<GameRooms> => {
  try {
    const aspect = await aspectOnShard(shard.url, fetch, gameId, account);
    return { rooms: aspect === null ? [] : [aspectChatRoom(shard.chainId, gameId, aspect)], isUnread: false };
  } catch (error) {
    console.error("chat_aspect_unavailable", shard.chainId, gameId, error);
    return UNREAD;
  }
};

export const isRoomMember = async (db: D1Database, realmsId: string, room: ChatRoomId): Promise<boolean> =>
  room === GLOBAL_CHAT_CHANNEL_ID || (await gameRoomsOf(db, realmsId)).rooms.includes(room);
