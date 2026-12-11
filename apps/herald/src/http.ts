import { createHash, randomUUID } from "node:crypto";
import type { NodeHealth } from "./node-health";
import { prepareFrontierLeaderboard } from "./native/frontier-leaderboard";
import type {
  HeraldAspectRoster,
  HeraldAspectRosterMember,
  HeraldFrontierLeaderboard,
  HeraldGameStats,
  HeraldGameActivity,
} from "@bibliothecadao/eternum/game-sync";
import { aspects } from "@bibliothecadao/types";
import { buildAspectRoster } from "./native/aspect-roster";
import { required, number } from "./native/values";
import { isSeasonOneGame } from "./native/season-one";
import { parseStoryHistoryCursor } from "@bibliothecadao/eternum/game-sync";
import { GameFinalizedError } from "./world-fold";
import { buildNativeDirectory, directoryForPlayer, directoryStatus } from "./native/read-models";
import { isCheckGame, type DirectoryInput, type GameDirectorySource } from "./game-directory";
import { dayOf } from "@bibliothecadao/eternum/expeditions";
import type { GameSnapshot, SnapshotNarrowing } from "./types";
import { ReviewScopeError, type HistoryQuery, type HistoryStore } from "./history-store";
import type { ShardManifest } from "@bibliothecadao/eternum/game-sync";
import { isDevShardChain } from "@realms-world/value-ledger/dev-shard";
import {
  HISTORY_PAGE_DEFAULT,
  HISTORY_PAGE_LIMIT,
  ROSTER_PAGE_DEFAULT,
  ROSTER_PAGE_LIMIT,
  SNAPSHOT_ROW_LIMIT,
  STATS_CACHE_SECONDS,
} from "./http-limits";
import { matchHeraldGetRoute } from "./http-routes";
import { loopWork } from "./loop-stall";
import { WATCH_LINES, type HttpSlowLine } from "./watch-lines";

interface SnapshotSource extends GameDirectorySource {
  gameRowCount: (model: string, gameId: string, aspectMembers?: boolean) => number;
  snapshot: (
    gameId: string,
    confirmedBlock: number,
    models?: readonly string[],
    actor?: string,
    narrowing?: SnapshotNarrowing,
  ) => GameSnapshot;
}

interface WorldReadModels {
  directory: (input: DirectoryInput) => ReturnType<typeof buildNativeDirectory>;
}

interface HeraldHttpState {
  subscribeConfirmedChanges?: (listener: (models: ReadonlySet<string>) => void) => () => void;
  readModels?: WorldReadModels;
  ingestionFailure?: () => { block: number | null; transactionHash: string; error: string } | undefined;
  chain: string;
  manifest: ShardManifest;
  schemas: Record<string, unknown>;
  worldAddress: string;
  confirmedBlock: () => number;
  chainTimestamp: () => number;
  decodedModelCount: number;
  fold: SnapshotSource;
  history?: Pick<
    HistoryStore,
    "queryStoryCursor" | "queryEvents" | "reviewSnapshot" | "frontierHistory" | "frontierDayRanks" | "gameActivity"
  >;
  undecodableEventCount: () => number;
  /** The node's last memory sample (node-health.ts); null while none can be read. */
  nodeHealth: () => NodeHealth | null;
}

const PUBLIC_READ_HEADERS = {
  "access-control-allow-methods": "GET, OPTIONS",
  "access-control-allow-origin": "*",
  "cache-control": "no-store",
} as const;

const JSON_READ_HEADERS = { ...PUBLIC_READ_HEADERS, "content-type": "application/json;charset=utf-8" } as const;

const jsonResponse = (body: unknown, status = 200): Response =>
  Response.json(body, { headers: PUBLIC_READ_HEADERS, status });

const selectModels = (snapshot: GameSnapshot, names: string[]): GameSnapshot => {
  if (names.length === 0) return snapshot;
  const requested = new Set(names);
  const available = new Set(snapshot.models.map(({ model }) => model));
  const missing = [...requested].filter((model) => !available.has(model));
  if (missing.length > 0) throw new Error(`Unknown snapshot models: ${missing.join(", ")}`);
  return { ...snapshot, models: snapshot.models.filter(({ model }) => requested.has(model)) };
};

const requestedModels = (url: URL): string[] =>
  (url.searchParams.get("models") ?? "")
    .split(",")
    .map((model) => model.trim())
    .filter(Boolean);

const requestedAddress = (url: URL, name: "player" | "buyer"): string | undefined => {
  const value = url.searchParams.get(name);
  if (!value) return undefined;
  try {
    const address = BigInt(value);
    if (address > 0n) return `0x${address.toString(16)}`;
  } catch {
    // The stable field error below is more useful than BigInt's parser error.
  }
  throw new Error(
    name === "player"
      ? "Herald directory player must be a positive address"
      : "Herald gift seal buyer must be a positive address",
  );
};

const requestedPlayer = (url: URL): string | undefined => requestedAddress(url, "player");

const paginationValue = (
  url: URL,
  name: "limit" | "offset",
  fallback: number,
  pageLimit = HISTORY_PAGE_LIMIT,
): number => {
  const raw = url.searchParams.get(name);
  if (raw === null) return fallback;
  const value = Number(raw);
  const [minimum, maximum] = name === "limit" ? [1, pageLimit] : [0, Number.MAX_SAFE_INTEGER];
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`Herald history ${name} must be an integer from ${minimum} to ${maximum}`);
  }
  return value;
};

const historyQuery = (url: URL, gameId: string, aspectOwners: string[] | undefined): HistoryQuery => {
  if (url.searchParams.has("offset")) throw new Error("Herald history pages by before=<next_cursor>, not offset");
  return {
    before: url.searchParams.has("before") ? parseStoryHistoryCursor(url.searchParams.get("before")) : undefined,
    entityId: url.searchParams.get("entity_id") ?? undefined,
    gameId,
    limit: paginationValue(url, "limit", HISTORY_PAGE_DEFAULT),
    model: url.searchParams.get("model") ?? undefined,
    story: url.searchParams.get("story") ?? undefined,
    owner: aspectOwners ?? (url.searchParams.has("owner") ? url.searchParams.getAll("owner") : undefined),
  };
};

const historyAspect = (url: URL): number => {
  const aspect = Number(url.searchParams.get("aspect"));
  if (!aspects.some(({ id }) => id === aspect)) throw new Error(`Herald history aspect must be one of the Aspects`);
  return aspect;
};

export const createHeraldRequestHandler = (state: HeraldHttpState): ((request: Request) => Promise<Response>) => {
  const readModels = state.readModels ?? { directory: buildNativeDirectory };
  const directory = cachedDirectory(state, readModels.directory);
  const snapshotAnswers = perConfirmedBlock<string>(state);
  const leaderboard = cachedLeaderboard(state);
  const roster = cachedAspectRosters(state);
  const activity = cachedGameActivity(state);

  // Browsers hide a cross-origin request's connect, TLS and wait timings unless the response allows it. Only a dev chain
  // shows them: the chain identity, not a setting, decides, so no production deploy can carry it.
  const timingAllowed = isDevShardChain(state.manifest.chainId);
  const answerAspectRoster = (url: URL, requestedGame: string, aspect: number): Response => {
    if (!aspects.some(({ id }) => id === aspect)) return jsonResponse({ error: "unknown_aspect" }, 400);
    let page: { limit: number; offset: number };
    try {
      page = {
        limit: paginationValue(url, "limit", ROSTER_PAGE_DEFAULT, ROSTER_PAGE_LIMIT),
        offset: paginationValue(url, "offset", 0),
      };
    } catch {
      return jsonResponse({ error: "invalid_roster_page" }, 400);
    }
    const gameId = BigInt(requestedGame).toString();
    let members: HeraldAspectRosterMember[] | null;
    try {
      members = roster(gameId, aspect);
    } catch (error) {
      return jsonResponse({ error: error instanceof Error ? error.message : String(error) }, 503);
    }
    if (!members) return jsonResponse({ error: "no_aspect_race" }, 404);
    const body: HeraldAspectRoster = {
      game_id: gameId,
      aspect,
      total: members.length,
      ...page,
      members: members.slice(page.offset, page.offset + page.limit),
    };
    const response = jsonResponse(body);
    response.headers.set("X-Confirmed-Block", String(state.confirmedBlock()));
    return response;
  };

  const answerGiftSeals = (url: URL, requestedGame: string): Response => {
    let buyer: string | undefined;
    try {
      buyer = requestedAddress(url, "buyer");
    } catch {
      return jsonResponse({ error: "invalid_buyer" }, 400);
    }
    const targetGame = BigInt(requestedGame);
    const targetBuyer = buyer ? BigInt(buyer) : null;
    const purchases = state.fold
      .modelRows("GiftSealPurchase")
      .filter((row) => {
        if (BigInt(String(row.value.game_id)) !== targetGame) return false;
        if (targetBuyer !== null && BigInt(String(row.value.buyer)) !== targetBuyer) return false;
        return true;
      })
      .map((row) => ({
        id: BigInt(String(row.value.id)).toString(),
        buyer: `0x${BigInt(String(row.value.buyer)).toString(16)}`,
      }))
      .sort((left, right) => {
        const a = BigInt(left.id);
        const b = BigInt(right.id);
        return a < b ? -1 : a > b ? 1 : 0;
      });
    const confirmedBlock = state.confirmedBlock();
    const response = jsonResponse({
      confirmed_block: confirmedBlock,
      game_id: targetGame.toString(),
      purchases,
    });
    response.headers.set("X-Confirmed-Block", String(confirmedBlock));
    return response;
  };

  const answerGameStats = async (requestedGame: string): Promise<Response> => {
    const gameId = BigInt(requestedGame).toString();
    let body: HeraldGameStats;
    try {
      const game = directory.read().games.find((entry) => String(entry.game_id) === gameId);
      if (!game) return jsonResponse({ error: "unknown_game" }, 404);
      body = {
        game_id: gameId,
        players: game.player_count,
        realms: game.settled_realms_count,
        ...(await activity(gameId)),
      };
    } catch {
      return jsonResponse({ error: "stats_unavailable" }, 503);
    }
    const response = jsonResponse(body);
    response.headers.set("cache-control", `public, max-age=${STATS_CACHE_SECONDS}`);
    return response;
  };

  const unscopedReadRefusal = (url: URL, gameId: string): Response | undefined => {
    if (url.searchParams.get("actor")) return undefined;
    const models = requestedModels(url);
    if (models.length === 0) return jsonResponse({ error: "snapshot_models_required" }, 400);
    const aspectMembers = url.searchParams.has("aspect_members");
    const rows = models.reduce((sum, model) => sum + state.fold.gameRowCount(model, gameId, aspectMembers), 0);
    if (rows <= SNAPSHOT_ROW_LIMIT) return undefined;
    return jsonResponse({ error: "snapshot_too_large", rows, limit: SNAPSHOT_ROW_LIMIT }, 413);
  };

  const answer = async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { headers: PUBLIC_READ_HEADERS, status: 204 });
    const route = request.method === "GET" ? matchHeraldGetRoute(url.pathname) : null;
    if (!route) return jsonResponse({ error: "not_found" }, 404);
    loopWork.mark(`http:${route.name}`);

    if (route.name === "updates") {
      return streamDirectoryUpdates(request, state, directory.revision);
    }
    if (route.name === "manifest") return jsonResponse(state.manifest);
    if (route.name === "schema") {
      const identity = route.params[0];
      const schema = Object.hasOwn(state.schemas, identity) ? state.schemas[identity] : undefined;
      return schema ? jsonResponse(schema) : jsonResponse({ error: "UNKNOWN_RELEASE_SCHEMA" }, 404);
    }
    if (route.name === "health") {
      const failure = state.ingestionFailure?.();
      return jsonResponse(
        {
          ...(failure ? { ingestion_failure: failure } : {}),
          confirmed_block: state.confirmedBlock(),
          decoded_models: state.decodedModelCount,
          service: "herald",
          success: !failure,
          undecodable_events: state.undecodableEventCount(),
          node: state.nodeHealth(),
        },
        failure ? 503 : 200,
      );
    }

    if (route.name === "directory") {
      let player: string | undefined;
      try {
        player = requestedPlayer(url);
      } catch (error) {
        return jsonResponse({ error: error instanceof Error ? error.message : String(error) }, 400);
      }
      try {
        return jsonResponse({ ...directory.read(player), world_address: state.worldAddress });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        console.error(JSON.stringify({ event: "herald_directory_failed", error: message, player: player ?? null }));
        return jsonResponse({ error: message }, 500);
      }
    }

    if (route.name === "dayRanks") {
      const dayIndex = Number(route.params[1]);
      if (!Number.isSafeInteger(dayIndex)) return jsonResponse({ error: "invalid_day_index" }, 400);
      if (!state.history || state.undecodableEventCount() > 0)
        return jsonResponse({ error: "day_ranks_unavailable" }, 503);
      try {
        const ranks = await state.history.frontierDayRanks(
          BigInt(route.params[0]).toString(),
          dayIndex,
          state.confirmedBlock(),
        );
        return ranks ? jsonResponse(ranks) : jsonResponse({ error: "day_ranks_not_closed" }, 404);
      } catch {
        return jsonResponse({ error: "day_ranks_unavailable" }, 503);
      }
    }

    if (route.name === "site") {
      const site = state.fold.keyedRow("ExpeditionSite", [route.params[0], route.params[1]]);
      return site ? jsonResponse(site) : jsonResponse({ error: "unknown_site" }, 404);
    }

    if (route.name === "leaderboard") {
      if (isSeasonOneGame(state.fold.modelRows, route.params[0]))
        return jsonResponse({ error: "season_one_ranks_aspects" }, 404);
      try {
        const gameId = route.params[0];
        const head = state.confirmedBlock();
        const board = await leaderboard(gameId);
        const response = jsonResponse(board);
        response.headers.set("X-Confirmed-Block", String(head));
        return response;
      } catch (error) {
        return jsonResponse({ error: error instanceof Error ? error.message : String(error) }, 503);
      }
    }

    if (route.name === "stats") return answerGameStats(route.params[0]);

    if (route.name === "roster") return answerAspectRoster(url, route.params[0], Number(route.params[1]));

    if (route.name === "giftSeals") return answerGiftSeals(url, route.params[0]);

    if (route.name === "storyEvents") {
      if (!state.history || state.undecodableEventCount() > 0)
        return jsonResponse({ error: "story_history_unavailable" }, 503);
      let after, limit;
      try {
        after = url.searchParams.has("after") ? parseStoryHistoryCursor(url.searchParams.get("after")) : null;
        limit = paginationValue(url, "limit", 100);
      } catch {
        return jsonResponse({ error: "invalid_story_cursor" }, 400);
      }
      try {
        return jsonResponse(await state.history.queryStoryCursor(after, limit));
      } catch {
        return jsonResponse({ error: "story_history_unavailable" }, 503);
      }
    }

    if (route.name === "history") {
      if (!state.history) return jsonResponse({ error: "history_unavailable" }, 503);
      try {
        const gameId = route.params[0];
        const owners = url.searchParams.has("aspect")
          ? (roster(gameId, historyAspect(url)) ?? []).map((member) => member.owner)
          : undefined;
        const page = await state.history.queryEvents(historyQuery(url, gameId, owners));
        return jsonResponse(owners === undefined ? page : { ...page, owners });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return jsonResponse({ error: message }, 400);
      }
    }

    if (route.name === "reviewSnapshot") {
      if (!state.history) return jsonResponse({ error: "history_unavailable" }, 503);
      const snapshot = await reviewSnapshot(state.history, route.params[0], url);
      if (snapshot instanceof Response) return snapshot;
      return snapshot ? jsonResponse(snapshot) : jsonResponse({ error: "review_snapshot_not_frozen" }, 404);
    }

    if (route.name === "snapshot") {
      const refusal = unscopedReadRefusal(url, route.params[0]);
      if (refusal) return refusal;
      try {
        const gameId = route.params[0];
        const answer = () => snapshotBody(state, gameId, url);
        const body = url.searchParams.has("actor")
          ? answer()
          : snapshotAnswers(`${gameId}?${url.searchParams}`, answer);
        return new Response(body, { headers: JSON_READ_HEADERS, status: 200 });
      } catch (error) {
        if (error instanceof GameFinalizedError)
          return jsonResponse({ error: "game_finalized", game_id: error.gameId, message: error.message }, 409);
        const message = error instanceof Error ? error.message : String(error);
        return jsonResponse({ error: message }, 400);
      }
    }

    const unreachable: never = route.name;
    throw new Error(`Unhandled Herald route: ${unreachable}`);
  };
  return async (request) => {
    const startedAt = performance.now();
    const response = await answer(request);
    if (timingAllowed) response.headers.set("Timing-Allow-Origin", "*");
    logSlowAnswer(request, response.status, performance.now() - startedAt);
    return response;
  };
};

const CALLER_SALT = randomUUID();

const callerOf = (request: Request): string | null => {
  const address = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for");
  return address && createHash("sha256").update(`${CALLER_SALT}:${address}`).digest("hex").slice(0, 12);
};

function logSlowAnswer(request: Request, status: number, elapsedMs: number): void {
  if (elapsedMs < WATCH_LINES.slowAnswerMs) return;
  const url = new URL(request.url);
  console.info(
    JSON.stringify({
      event: WATCH_LINES.events.httpSlow,
      path: url.pathname,
      query: url.search,
      status,
      durationMs: Math.round(elapsedMs),
      userAgent: request.headers.get("user-agent"),
      caller: callerOf(request),
    } satisfies HttpSlowLine),
  );
}

function cachedGameActivity(state: HeraldHttpState) {
  const answers = new Map<string, { readAt: number; activity: Promise<HeraldGameActivity> }>();
  return (gameId: string): Promise<HeraldGameActivity> => {
    if (!state.history) return Promise.reject(new Error("history_unavailable"));
    const now = Date.now();
    const cached = answers.get(gameId);
    if (cached && now - cached.readAt < STATS_CACHE_SECONDS * 1_000) return cached.activity;
    const activity = state.history.gameActivity(gameId);
    answers.set(gameId, { readAt: now, activity });
    activity.catch(() => answers.get(gameId)?.activity === activity && answers.delete(gameId));
    return activity;
  };
}

/** Only successful known-game results enter the cache; the next head replaces the entire generation. */
function cachedLeaderboard(state: HeraldHttpState) {
  let block = -1;
  const responses = new Map<string, HeraldFrontierLeaderboard>();
  return async (requestedGame: string): Promise<HeraldFrontierLeaderboard> => {
    const head = state.confirmedBlock();
    if (block !== head) {
      responses.clear();
      block = head;
    }
    const gameId = BigInt(requestedGame).toString();
    const cached = responses.get(gameId);
    if (cached) return cached;
    const rules = required(state.fold.modelRows("SliceRules"), gameId, "SliceRules");
    let response: HeraldFrontierLeaderboard;
    if (number(rules.day_unit_seconds) > 0) {
      if (!state.history || state.undecodableEventCount() > 0) throw new Error("Frontier history unavailable");
      const rank = prepareFrontierLeaderboard(state.fold.modelRows, gameId);
      const history = await state.history.frontierHistory(gameId, head);
      response = rank(history);
    } else {
      throw new Error(`Game ${gameId} has no Frontier leaderboard`);
    }
    if (state.confirmedBlock() === head) responses.set(gameId, response);
    return response;
  };
}

function cachedAspectRosters(state: HeraldHttpState) {
  let block = -1;
  const rosters = new Map<string, HeraldAspectRosterMember[] | null>();
  return (gameId: string, aspect: number): HeraldAspectRosterMember[] | null => {
    const head = state.confirmedBlock();
    if (block !== head) {
      rosters.clear();
      block = head;
    }
    const key = `${gameId}:${aspect}`;
    const cached = rosters.get(key);
    if (cached !== undefined) return cached;
    const built = buildAspectRoster(state.fold.modelRows, gameId, aspect);
    rosters.set(key, built);
    return built;
  };
}

async function reviewSnapshot(history: Pick<HistoryStore, "reviewSnapshot">, gameParam: string, url: URL) {
  try {
    return await history.reviewSnapshot(BigInt(gameParam).toString(), {
      actor: url.searchParams.get("actor") ?? undefined,
      visit: url.searchParams.get("visit") ?? undefined,
    });
  } catch (error) {
    if (!(error instanceof ReviewScopeError)) throw error;
    return jsonResponse({ error: error instanceof Error ? error.message : String(error) }, 400);
  }
}

function snapshotBody(state: HeraldHttpState, gameId: string, url: URL): string {
  const models = requestedModels(url);
  const snapshot = state.fold.snapshot(
    gameId,
    state.confirmedBlock(),
    models,
    url.searchParams.get("actor") ?? undefined,
    { owner: url.searchParams.get("owner") ?? undefined, aspectMembers: url.searchParams.has("aspect_members") },
  );
  return JSON.stringify(selectModels(snapshot, models));
}

function perConfirmedBlock<Answer>(state: Pick<HeraldHttpState, "confirmedBlock" | "fold">) {
  let generation: string | undefined;
  const answers = new Map<string, Answer>();
  return (request: string, build: () => Answer): Answer => {
    const current = `${state.confirmedBlock()}:${state.fold.directoryRevision()}`;
    if (current !== generation) {
      answers.clear();
      generation = current;
    }
    const known = answers.get(request);
    if (known !== undefined) return known;
    const built = build();
    answers.set(request, built);
    return built;
  };
}

/** One cache generation per confirmed head, shared by all readers and directory subscribers. */
function cachedDirectory(state: HeraldHttpState, build: WorldReadModels["directory"]) {
  let block = -1;
  let revision = "";
  let timestamp = -1;
  let foldRevision = -1;
  let response: ReturnType<typeof buildNativeDirectory> | undefined;
  const rows = perConfirmedBlock<ReturnType<GameDirectorySource["modelRows"]>>(state);
  const fold: GameDirectorySource = {
    structurePosition: (game, entity) => state.fold.structurePosition(game, entity),
    keyedRow: (model, keys) => state.fold.keyedRow(model, keys),
    directoryRevision: () => state.fold.directoryRevision(),
    modelRows: (model) => rows(model, () => state.fold.modelRows(model)),
  };
  const refresh = () => {
    const nextBlock = state.confirmedBlock();
    const nextTimestamp = state.chainTimestamp();
    const nextFoldRevision = state.fold.directoryRevision();
    if (block === nextBlock && timestamp === nextTimestamp && foldRevision === nextFoldRevision) return;
    const nextRevision = `${nextFoldRevision}:${directoryClock({ ...state, fold })}`;
    if (block !== nextBlock || revision !== nextRevision) response = undefined;
    revision = nextRevision;
    block = nextBlock;
    timestamp = nextTimestamp;
    foldRevision = nextFoldRevision;
  };
  return {
    revision: () => {
      refresh();
      return revision;
    },
    read: (playerAddress?: string) => {
      refresh();
      if (!response) {
        response = build({
          chain: state.chain,
          confirmedBlock: block,
          timestamp: state.chainTimestamp(),
          fold,
        });
      }
      return directoryForPlayer(response, {
        chain: state.chain,
        confirmedBlock: block,
        timestamp,
        fold,
        playerAddress,
      });
    },
  };
}

// Empty blocks can cross a start, end or Frontier day without writing any row.
function directoryClock(state: Pick<HeraldHttpState, "chainTimestamp"> & { fold: GameDirectorySource }): string {
  const rules = new Map(
    state.fold.modelRows("SliceRules").map(({ value }) => [BigInt(value.game_id as string).toString(), value]),
  );
  return JSON.stringify(
    state.fold
      .modelRows("GameRegistry")
      .filter(({ value }) => !isCheckGame(value))
      .map(({ value: game }) => {
        const config = rules.get(BigInt(game.game_id as string).toString());
        if (!config) throw new Error(`Missing native SliceRules for game ${game.game_id}`);
        const dayUnitSeconds = Number(config.day_unit_seconds);
        const now = state.chainTimestamp();
        return [directoryStatus(game, now), dayUnitSeconds === 0 ? null : seasonDayOf(game, dayUnitSeconds, now)];
      }),
  );
}

function seasonDayOf(game: Record<string, unknown>, dayUnitSeconds: number, now: number): number | null {
  const calendar = {
    dayUnitSeconds,
    seed: BigInt(game.seed as string),
    scheduledEndAt: Number(game.scheduled_end_at),
    endAt: Number(game.end_at),
    startMainAt: Number(game.start_main_at),
  };
  return dayOf(calendar, now)?.index ?? null;
}

function streamDirectoryUpdates(request: Request, state: HeraldHttpState, revision: () => string): Response {
  if (!state.subscribeConfirmedChanges) return jsonResponse({ error: "directory_stream_unavailable" }, 503);
  try {
    return directoryUpdates(request, state.subscribeConfirmedChanges, revision);
  } catch (error) {
    return jsonResponse({ error: String(error) }, 503);
  }
}

function directoryUpdates(
  request: Request,
  subscribe: NonNullable<HeraldHttpState["subscribeConfirmedChanges"]>,
  revision: () => string,
): Response {
  const message = new TextEncoder().encode("data: changed\n\n");
  let previous = revision();
  let unsubscribe = () => {};
  let close = () => {};
  const cleanup = () => {
    unsubscribe();
    request.signal.removeEventListener("abort", close);
  };
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      close = () => {
        cleanup();
        controller.close();
      };
      if (request.signal.aborted) return close();
      request.signal.addEventListener("abort", close, { once: true });
      unsubscribe = subscribe(() => {
        const current = revision();
        if (current === previous || (controller.desiredSize ?? 0) <= 0) return;
        previous = current;
        controller.enqueue(message);
      });
      // Every connection, including a reconnect, invalidates the previous directory snapshot.
      controller.enqueue(message);
    },
    cancel: cleanup,
  });
  return new Response(stream, {
    headers: {
      ...PUBLIC_READ_HEADERS,
      "content-type": "text/event-stream",
      "x-accel-buffering": "no",
    },
  });
}
