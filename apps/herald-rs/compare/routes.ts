import tables from "../../../contracts/l3/world-native/schema/native-tables.json";
import { aspects } from "../../../packages/types/src/constants/aspects";
import { SCOPE_RULE_MODELS } from "../../../packages/core/src/sync/model-manifest";
import type {
  HeraldGameDirectory,
  HeraldGameSnapshot,
  ShardManifest,
} from "../../../packages/core/src/sync/herald-http-types";
import { STORY_PATHS, historyPaths, nextPagePath } from "./history";

interface CheckpointRows {
  native_schema_identity: string;
  models: { model: string; rows: { key: Record<string, unknown>; value: Record<string, unknown> }[] }[];
}

export interface RouteFacts {
  schemas: string[];
  games: string[];
  clientModels: string[];
  players: Map<string, string[]>;
  buyers: Map<string, string[]>;
  sites: Map<string, string[]>;
  aspects: number[];
}

export interface Facts extends RouteFacts {
  rules: Map<string, Record<string, Record<string, unknown>>>;
}

export interface RouteResult {
  head: number;
  paths: number;
  unaligned: number;
  mismatches: string[];
  ms: { ts: number; rs: number };
}

export interface StreamStep {
  head: number;
  ts: boolean;
  rs: boolean;
}

const ACTOR_SAMPLE = 25;
export const SITE_SAMPLE = 20;
const CONCURRENCY = 8;
const ALIGN_READS = 10;
const ALIGN_PAUSE_MS = 200;
const ASPECTS = aspects.map(({ id }) => id);
const FACT_MODELS = {
  players: ["PlayerEntry", "player"],
  buyers: ["GiftSealPurchase", "buyer"],
  sites: ["ExpeditionSite", "entity_id"],
} as const;

const hexFelt = (value: unknown) => `0x${BigInt(String(value)).toString(16)}`;

function byGame(rows: CheckpointRows["models"][number]["rows"], field: string): Map<string, string[]> {
  const found = new Map<string, Set<string>>();
  for (const { key, value } of rows) {
    const game = BigInt(String(key.game_id ?? value.game_id)).toString();
    const entry = found.get(game) ?? new Set<string>();
    entry.add(hexFelt(value[field] ?? key[field]));
    found.set(game, entry);
  }
  return new Map([...found].map(([game, values]) => [game, [...values].sort()]));
}

const clientModelsAmong = (present: Set<string>) =>
  Object.entries(tables.syncScopes as Record<string, unknown>)
    .filter(([model, rule]) => rule !== "internal" && present.has(model))
    .map(([model]) => model);

function gameRules(rows: (model: string) => CheckpointRows["models"][number]["rows"]) {
  const rules = new Map<string, Record<string, Record<string, unknown>>>();
  for (const model of SCOPE_RULE_MODELS)
    for (const { key, value } of rows(model)) {
      const game = BigInt(String(key.game_id)).toString();
      rules.set(game, { ...rules.get(game), [model]: { ...key, ...value } });
    }
  return rules;
}

export function readFacts(checkpoint: CheckpointRows): Facts {
  const rows = (model: string) => checkpoint.models.find((entry) => entry.model === model)?.rows ?? [];
  return {
    schemas: [checkpoint.native_schema_identity],
    games: [...new Set(rows("GameRegistry").map(({ key }) => BigInt(String(key.game_id)).toString()))],
    clientModels: clientModelsAmong(new Set(checkpoint.models.map(({ model }) => model))),
    players: byGame(rows(FACT_MODELS.players[0]), FACT_MODELS.players[1]),
    buyers: byGame(rows(FACT_MODELS.buyers[0]), FACT_MODELS.buyers[1]),
    sites: byGame(rows(FACT_MODELS.sites[0]), FACT_MODELS.sites[1]),
    aspects: ASPECTS,
    rules: gameRules(rows),
  };
}

async function readJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return (await response.json()) as T;
}

async function liveRows(base: string, game: string, model: string) {
  const response = await fetch(`${base}/games/${game}/snapshot?models=${model}`);
  const body = (await response.json()) as HeraldGameSnapshot & { error?: string };
  if (response.status === 409 && body.error === "game_finalized") return [];
  if (!response.ok) throw new Error(`${base} answered ${response.status} for game ${game}'s ${model}`);
  return body.models.find((entry) => entry.model === model)?.rows ?? [];
}

const gameId = ({ game_id }: { game_id: number }) => BigInt(String(game_id)).toString();

export async function factsFromRoutes(base: string): Promise<RouteFacts & { openGames: string[] }> {
  const manifest = await readJson<ShardManifest>(`${base}/manifest`);
  const directory = await readJson<HeraldGameDirectory>(`${base}/games`);
  const games = directory.games.map(gameId);
  const byModel = { players: new Map(), buyers: new Map(), sites: new Map() } satisfies Record<
    keyof typeof FACT_MODELS,
    Map<string, string[]>
  >;
  for (const game of games)
    for (const [name, [model, field]] of Object.entries(FACT_MODELS)) {
      const rows = await liveRows(base, game, model);
      byModel[name as keyof typeof FACT_MODELS].set(
        game,
        [...new Set(rows.map(({ value }) => hexFelt(value[field])))].sort(),
      );
    }
  return {
    schemas: [...new Set(Object.values(manifest.releases).map(({ schema }) => schema))],
    games,
    clientModels: clientModelsAmong(new Set(Object.keys(tables.syncScopes))),
    ...byModel,
    aspects: ASPECTS,
    openGames: directory.games.filter(({ status }) => status !== "Settled").map(gameId),
  };
}

export function routePaths(facts: RouteFacts, full: boolean): string[] {
  const paths = ["/manifest", "/health", "/nowhere", "/games/1/snapshot?actor=0x0"];
  const everyPlayer = [...new Set([...facts.players.values()].flat())].sort();
  paths.push(
    ...facts.schemas.map((schema) => `/schemas/${schema}`),
    "/schemas/unpublished",
    "/schemas/__proto__",
    "/schemas/",
  );
  paths.push("/games", "/games?player=0", "/games?player=nope", "/games?player=0x1", ...STORY_PATHS);
  for (const player of full ? everyPlayer : everyPlayer.slice(0, ACTOR_SAMPLE)) paths.push(`/games?player=${player}`);
  for (const game of facts.games) {
    const base = `/games/${game}`;
    paths.push(`${base}/snapshot`, `${base}/snapshot?models=NoSuchModel`, `${base}/leaderboard`);
    paths.push(`${base}/snapshot?models=${facts.clientModels.slice(0, 3).join(",")}`);
    for (const model of facts.clientModels) paths.push(`${base}/snapshot?models=${model}`);
    const buyers = facts.buyers.get(game) ?? [];
    paths.push(`${base}/gift-seals`, `${base}/gift-seals?buyer=nope`);
    if (buyers[0]) paths.push(`${base}/gift-seals?buyer=${buyers[0]}`);
    for (const aspect of [...facts.aspects, 999]) paths.push(`${base}/aspects/${aspect}/members`);
    if (facts.aspects[0] !== undefined) {
      const aspect = facts.aspects[0];
      paths.push(`${base}/aspects/${aspect}/members?limit=100&offset=3`, `${base}/aspects/${aspect}/members?limit=0`);
    }
    for (const site of (facts.sites.get(game) ?? []).slice(0, SITE_SAMPLE))
      paths.push(`${base}/sites/${BigInt(site).toString()}`);
    paths.push(`${base}/sites/1`);
    const players = facts.players.get(game) ?? [];
    paths.push(...historyPaths(base, players, facts.sites.get(game) ?? [], facts.aspects));
    for (const player of full ? players : players.slice(0, ACTOR_SAMPLE))
      paths.push(`${base}/snapshot?actor=${player}`);
    paths.push(
      `${base}/snapshot?models=RaceResult,AspectHyperstructure,HomeAspect,RaceMember,Structure&aspect_members`,
    );
    for (const player of players.slice(0, 5)) {
      paths.push(`${base}/snapshot?actor=${player}&models=Structure,ExplorerTroops`);
      paths.push(`${base}/snapshot?models=Structure,ExplorerTroops&owner=${player}`);
    }
  }
  return paths;
}

export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

export function sharedHealth(health: Record<string, unknown>): Record<string, unknown> {
  const { acting: _acting, snapshots: _snapshots, ...shared } = health;
  return shared;
}

interface Read {
  status: number;
  block: string | null;
  body: string;
  parsed?: unknown;
  ms: number;
}

async function read(base: string, path: string): Promise<Read> {
  const started = performance.now();
  const response = await fetch(base + path);
  const text = await response.text();
  const ms = performance.now() - started;
  const header = response.headers.get("x-confirmed-block");
  try {
    const parsed = JSON.parse(text);
    const body = canonical(path === "/health" ? sharedHealth(parsed) : parsed);
    return { status: response.status, block: header ?? blockInBody(parsed), body, parsed, ms };
  } catch {
    return { status: response.status, block: header, body: text, ms };
  }
}

function blockInBody(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== "object") return null;
  const { confirmed_block: confirmed, complete_through_block: complete } = parsed as Record<string, unknown>;
  const block = confirmed ?? complete;
  return block === undefined || block === null ? null : String(block);
}

async function readPair(path: string, bases: { ts: string; rs: string }) {
  const pair = { ts: await read(bases.ts, path), rs: await read(bases.rs, path) };
  if (pair.ts.block !== null || pair.rs.block !== null) return { ...pair, aligned: pair.ts.block === pair.rs.block };
  const again = await read(bases.ts, path);
  return { ...pair, aligned: again.status === pair.ts.status && again.body === pair.ts.body };
}

async function readAligned(
  path: string,
  bases: { ts: string; rs: string },
): Promise<{ ts: Read; rs: Read; aligned: boolean }> {
  let pair = await readPair(path, bases);
  for (let tries = 1; tries < ALIGN_READS && !pair.aligned; tries++) {
    await Bun.sleep(ALIGN_PAUSE_MS);
    pair = await readPair(path, bases);
  }
  return pair;
}

export async function confirmedBlock(base: string): Promise<number | undefined> {
  try {
    const health = (await (await fetch(`${base}/health`)).json()) as { confirmed_block?: number };
    return health.confirmed_block;
  } catch {
    return undefined;
  }
}

export function watchDirectory() {
  const controller = new AbortController();
  const seen = { header: "", messages: 0, unexpected: [] as string[] };
  const open = (base: string) =>
    void (async () => {
      const response = await fetch(`${base}/games/updates`, { signal: controller.signal });
      seen.header = `${response.status} ${response.headers.get("content-type")}`;
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let pending = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        pending += decoder.decode(value, { stream: true });
        for (let end = pending.indexOf("\n\n"); end >= 0; end = pending.indexOf("\n\n")) {
          const message = pending.slice(0, end);
          if (message === "data: changed") seen.messages++;
          else seen.unexpected.push(message);
          pending = pending.slice(end + 2);
        }
      }
    })().catch((error) => {
      if (!controller.signal.aborted) seen.unexpected.push(String(error));
    });
  return { seen, open, stop: () => controller.abort() };
}

export async function compareRoutes(
  head: number,
  paths: string[],
  bases: { ts: string; rs: string },
): Promise<RouteResult> {
  const mismatches: string[] = [];
  const ms = { ts: 0, rs: 0 };
  let unaligned = 0;
  let next = 0;
  const worker = async () => {
    while (next < paths.length) {
      const path = paths[next++]!;
      const { ts, rs, aligned } = await readAligned(path, bases);
      ms.ts += ts.ms;
      ms.rs += rs.ms;
      const following = nextPagePath(path, ts.parsed);
      if (following) paths.push(following);
      if (!aligned) {
        unaligned++;
        mismatches.push(`${head} ${path}: never read at one confirmed block, ts at ${ts.block} rs at ${rs.block}`);
      } else if (ts.status !== rs.status || ts.body !== rs.body)
        mismatches.push(
          `${head} ${path}: ts ${ts.status} ${ts.body.slice(0, 300)} | rs ${rs.status} ${rs.body.slice(0, 300)}`,
        );
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return { head, paths: paths.length, unaligned, mismatches, ms: { ts: Math.round(ms.ts), rs: Math.round(ms.rs) } };
}
