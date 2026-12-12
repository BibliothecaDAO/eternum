import {
  HeraldHttpError,
  type HeraldAspectRoster,
  type HeraldGameDirectory,
  type HeraldFrontierDayRanks,
  type HeraldFrontierLeaderboard,
  type HeraldGameSnapshot,
  type HeraldHistoryPage,
} from "../sync/herald-http-types";
import type { ScopeSelection } from "../sync/herald-game-sync-transport";
import type {
  NativeModelName,
  nativeSyncScopes,
  NativeStoryVariant,
} from "../../../../contracts/l3/world-native/schema/client.gen";

import type { Shard } from "./shard";

const buildHeraldUrl = (shard: Pick<Shard, "url">, pathname: string): string => {
  const url = new URL(shard.url);
  const prefix = url.pathname.replace(/\/+$/, "");
  url.pathname = `${prefix}${pathname}`;
  url.search = "";
  url.hash = "";
  return url.toString();
};

export { HeraldHttpError } from "../sync/herald-http-types";

const readErrorCode = async (response: Response): Promise<string | undefined> => {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body?.error === "string" ? body.error : undefined;
  } catch {
    return undefined;
  }
};

const fetchHeraldJson = async <Payload>(url: string, description: string): Promise<Payload> => {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: "manual" });
  if (!response.ok) {
    const code = await readErrorCode(response);
    throw new HeraldHttpError(
      `${description} failed: ${response.status} ${response.statusText}`,
      response.status,
      code,
    );
  }
  return (await response.json()) as Payload;
};

export const fetchHeraldGameDirectory = async (
  shard: Pick<Shard, "url">,
  playerAddress?: string,
): Promise<HeraldGameDirectory> => {
  const url = new URL(buildHeraldUrl(shard, "/games"));
  if (playerAddress) url.searchParams.set("player", playerAddress);
  return fetchHeraldJson(url.toString(), `Herald directory for ${shard.url}`);
};

/**
 * One game's current facts for these models; with an actor, only what that player's scope holds. With an owner, every
 * model that carries an owner narrows to that account's rows and those of its structures, such as its armies.
 */
export const fetchHeraldGameSnapshot = async (
  shard: Pick<Shard, "url">,
  gameId: number,
  models: readonly string[],
  actor?: string,
  owner?: string,
): Promise<HeraldGameSnapshot> => {
  if (!Number.isSafeInteger(gameId) || gameId <= 0) {
    throw new Error(`Herald snapshot requires a positive game id; received ${gameId}`);
  }
  if (models.length === 0) throw new Error("Herald snapshot requires at least one model");

  const url = new URL(buildHeraldUrl(shard, `/games/${gameId}/snapshot`));
  url.searchParams.set("models", [...new Set(models)].join(","));
  if (actor) url.searchParams.set("actor", actor);
  if (owner) url.searchParams.set("owner", owner);
  return fetchHeraldJson(url.toString(), `Herald snapshot for ${shard.url} game ${gameId}`);
};

export const fetchHeraldGameReviewSnapshot = async (
  shard: Pick<Shard, "url">,
  gameId: number,
  selection: ScopeSelection,
): Promise<HeraldGameSnapshot> => {
  if (!Number.isSafeInteger(gameId) || gameId <= 0) {
    throw new Error(`Herald review snapshot requires a positive game id; received ${gameId}`);
  }
  const url = new URL(buildHeraldUrl(shard, `/games/${gameId}/review/snapshot`));
  for (const [name, account] of Object.entries(selection)) if (account !== null) url.searchParams.set(name, account);
  return fetchHeraldJson(url.toString(), `Herald review snapshot for ${shard.url} game ${gameId}`);
};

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
  if (!Number.isSafeInteger(gameId) || gameId <= 0) {
    throw new Error(`Herald history requires a positive game id; received ${gameId}`);
  }
  const url = new URL(buildHeraldUrl(shard, `/games/${gameId}/history`));
  if (input.entityId !== undefined) url.searchParams.set("entity_id", String(input.entityId));
  if (input.limit !== undefined) url.searchParams.set("limit", String(input.limit));
  if (input.model) url.searchParams.set("model", input.model);
  if (input.story) url.searchParams.set("story", input.story);
  if (input.before) url.searchParams.set("before", input.before);
  for (const owner of [input.owner ?? []].flat()) url.searchParams.append("owner", owner);
  if (input.aspect !== undefined) url.searchParams.set("aspect", String(input.aspect));
  return fetchHeraldJson(url.toString(), `Herald history for ${shard.url} game ${gameId}`);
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
): Promise<Record<string, unknown> | null> => {
  try {
    return await fetchHeraldJson(
      buildHeraldUrl(shard, `/games/${gameId}/sites/${siteId}`),
      `Herald site ${siteId} for ${shard.url} game ${gameId}`,
    );
  } catch (error) {
    if (error instanceof HeraldHttpError && error.status === 404) return null;
    throw error;
  }
};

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

export const fetchHeraldLeaderboard = async (shard: Shard, gameId: number): Promise<HeraldFrontierLeaderboard> => {
  if (!Number.isSafeInteger(gameId) || gameId <= 0)
    throw new Error(`Herald leaderboard requires a positive game id; received ${gameId}`);
  const board = await fetchHeraldJson<HeraldFrontierLeaderboard>(
    buildHeraldUrl(shard, `/games/${gameId}/leaderboard`),
    `Herald leaderboard for ${shard.url} game ${gameId}`,
  );
  return board;
};

export const fetchHeraldAspectRoster = async (
  shard: Shard,
  gameId: number,
  aspect: number,
  page: { offset: number; limit: number },
): Promise<HeraldAspectRoster> => {
  const url = new URL(buildHeraldUrl(shard, `/games/${gameId}/aspects/${aspect}/members`));
  url.searchParams.set("offset", String(page.offset));
  url.searchParams.set("limit", String(page.limit));
  return fetchHeraldJson<HeraldAspectRoster>(
    url.toString(),
    `Herald Aspect ${aspect} members for ${shard.url} game ${gameId}`,
  );
};

/**
 * A Frontier day's closing ranks, frozen at the block before it ended; null while the day has not closed (Herald's
 * day_ranks_not_closed).
 */
export const fetchHeraldDayRanks = async (
  shard: Shard,
  gameId: number,
  dayIndex: number,
): Promise<HeraldFrontierDayRanks | null> => {
  if (!Number.isSafeInteger(dayIndex) || dayIndex < 0)
    throw new Error(`Herald day ranks require a day index; received ${dayIndex}`);
  const url = buildHeraldUrl(shard, `/games/${gameId}/days/${dayIndex}/ranks`);
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), redirect: "manual" });
  if (response.status === 404) return null;
  if (!response.ok)
    throw new Error(`Herald day ${dayIndex} ranks for ${shard.url} game ${gameId} failed: ${response.status}`);
  return (await response.json()) as HeraldFrontierDayRanks;
};

const directoryStreams = new Map<string, { source: EventSource; listeners: Set<() => void> }>();

/** One invalidation stream per shard, shared by every mounted directory consumer. */
export function subscribeHeraldDirectory(shard: Shard, onChange: () => void): () => void {
  const url = buildHeraldUrl(shard, "/games/updates");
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
