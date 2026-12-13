import {
  HeraldHttpError,
  type HeraldFrontierDayRanks,
  type HeraldGameSnapshot,
  type HeraldHistoryPage,
} from "../sync/herald-http-types";
import { heraldUrl, readHerald } from "../sync/herald-routes";
import type {
  NativeModelName,
  nativeSyncScopes,
  NativeStoryVariant,
} from "../../../../contracts/l3/world-native/schema/client.gen";

import type { Shard } from "./shard";

export { HeraldHttpError } from "../sync/herald-http-types";
export { readGameRows, readHerald } from "../sync/herald-routes";

type RecordedEvent = Exclude<keyof typeof nativeSyncScopes, NativeModelName>;

type HeraldHistoryRead = {
  limit?: number;
  model?: RecordedEvent;
  story?: NativeStoryVariant;
} & (
  | { owner?: string | readonly string[]; entityId?: never; aspect?: never }
  | { owner?: never; entityId?: bigint | number | string; aspect?: never }
  | { owner?: never; entityId?: never; aspect?: number }
);

export const fetchHeraldGameHistory = async (
  shard: Shard,
  gameId: number,
  input: HeraldHistoryRead & { before?: string } = {},
): Promise<HeraldHistoryPage> => {
  const { entityId, ...read } = input;
  return readHerald(shard.url, "history", { id: gameId, ...read, entity_id: entityId });
};

const nullWhereMissing = async <Answer>(read: Promise<Answer>): Promise<Answer | null> => {
  try {
    return await read;
  } catch (error) {
    if (error instanceof HeraldHttpError && error.status === 404) return null;
    throw error;
  }
};

export async function* heraldGameHistoryPages(
  shard: Shard,
  gameId: number,
  input: HeraldHistoryRead = {},
): AsyncGenerator<HeraldHistoryPage> {
  let before: string | undefined;
  do {
    const page = await fetchHeraldGameHistory(shard, gameId, { ...input, before });
    yield page;
    before = page.next_cursor ?? undefined;
  } while (before);
}

/**
 * One site's row by its entity, wherever it stands: its kind, place and starting guard, which never change. Null where
 * Herald holds no such site (or predates the read).
 */
export const fetchHeraldExpeditionSite = async (
  shard: Pick<Shard, "url">,
  gameId: number,
  siteId: number,
): Promise<Record<string, unknown> | null> =>
  nullWhereMissing(readHerald(shard.url, "site", { id: gameId, entity_id: siteId }));

export const snapshotModelRows = (snapshot: HeraldGameSnapshot, model: string): Array<Record<string, unknown>> => {
  const selected = snapshot.models.find((entry) => entry.model === model);
  if (!selected) throw new Error(`Herald snapshot omitted requested model ${model}`);
  return selected.rows.map((row) => row.value);
};

export const feltEquals = (left: unknown, right: unknown): boolean => {
  try {
    return BigInt(left as string | number | bigint) === BigInt(right as string | number | bigint);
  } catch {
    return false;
  }
};

/**
 * A Frontier day's closing ranks, frozen at the block before it ended; null while the day has not closed (Herald's
 * day_ranks_not_closed).
 */
export const fetchHeraldDayRanks = async (
  shard: Shard,
  gameId: number,
  dayIndex: number,
): Promise<HeraldFrontierDayRanks | null> =>
  nullWhereMissing(readHerald(shard.url, "dayRanks", { id: gameId, day: dayIndex }));

const directoryStreams = new Map<string, { source: EventSource; listeners: Set<() => void> }>();

/** One invalidation stream per shard, shared by every mounted directory consumer. */
export function subscribeHeraldDirectory(shard: Shard, onChange: () => void): () => void {
  const url = heraldUrl(shard.url, "directoryUpdates", {});
  let stream = directoryStreams.get(url);
  if (!stream) {
    const listeners = new Set<() => void>();
    const source = new EventSource(url);
    source.onmessage = () => {
      for (const listener of listeners) listener();
    };
    stream = { source, listeners };
    directoryStreams.set(url, stream);
  }
  stream.listeners.add(onChange);
  const subscribed = stream;
  return () => {
    if (!subscribed.listeners.delete(onChange)) return;
    if (!subscribed.listeners.size) {
      subscribed.source.close();
      directoryStreams.delete(url);
    }
  };
}
