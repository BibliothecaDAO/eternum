import type {
  HeraldAspectRoster,
  HeraldFrontierDayRanks,
  HeraldFrontierLeaderboard,
  HeraldGameDirectory,
  HeraldGameSnapshot,
  HeraldGameStats,
  HeraldHistoryPage,
  HeraldMessage,
  ShardManifest,
} from "./herald-http-types";
import { HeraldHttpError } from "./herald-http-types";
import type { HeraldStoryHistoryPage } from "./story-history-cursor";

type Reading = "one" | "many" | "list" | "optional list" | "flag";

export interface HeraldRoute {
  path: string;
  reads: Readonly<Record<string, Reading>> | "a model's fields";
}

export const HERALD_ROUTES = {
  manifest: { path: "/manifest", reads: {} },
  health: { path: "/health", reads: {} },
  schema: { path: "/schemas/:schema", reads: {} },
  directory: { path: "/games", reads: { player: "one" } },
  directoryUpdates: { path: "/games/updates", reads: {} },
  snapshot: {
    path: "/games/:id/snapshot",
    reads: { models: "list", actor: "one", owner: "one", aspect_members: "flag" },
  },
  entry: { path: "/games/:id/entry", reads: { actor: "one", visit: "one", models: "optional list" } },
  query: { path: "/games/:id/query", reads: "a model's fields" },
  aspectMembers: { path: "/games/:id/aspects/:aspect_id/members", reads: { limit: "one", offset: "one" } },
  site: { path: "/games/:id/sites/:entity_id", reads: {} },
  giftSeals: { path: "/games/:id/gift-seals", reads: { buyer: "one" } },
  history: {
    path: "/games/:id/history",
    reads: {
      model: "one",
      story: "one",
      owner: "many",
      entity_id: "one",
      aspect: "one",
      limit: "one",
      before: "one",
    },
  },
  stats: { path: "/games/:id/stats", reads: {} },
  leaderboard: { path: "/games/:id/leaderboard", reads: {} },
  dayRanks: { path: "/games/:id/days/:day/ranks", reads: {} },
  review: { path: "/games/:id/review/snapshot", reads: { actor: "one", visit: "one" } },
  stories: { path: "/history/story-events", reads: { after: "one", limit: "one" } },
} as const satisfies Record<string, HeraldRoute>;

export const HERALD_STREAM = {
  path: "/games/:id",
  reads: { actor: "one", visit: "one", models: "optional list" },
} as const satisfies HeraldRoute;

export type HeraldRouteName = keyof typeof HERALD_ROUTES;

interface HeraldAnswers {
  manifest: ShardManifest;
  directory: HeraldGameDirectory;
  snapshot: HeraldGameSnapshot;
  entry: readonly HeraldMessage[];
  site: Record<string, unknown>;
  aspectMembers: HeraldAspectRoster;
  history: HeraldHistoryPage;
  stats: HeraldGameStats;
  leaderboard: HeraldFrontierLeaderboard;
  dayRanks: HeraldFrontierDayRanks;
  review: HeraldGameSnapshot;
  stories: HeraldStoryHistoryPage;
}

type Answer<Name extends HeraldRouteName> = Name extends keyof HeraldAnswers ? HeraldAnswers[Name] : unknown;

type Places<Path extends string> = Path extends `${string}:${infer Place}/${infer Rest}`
  ? Place | Places<Rest>
  : Path extends `${string}:${infer Place}`
    ? Place
    : never;

type Single = string | number | bigint;
type Optional = { one: Single; many: Single | readonly Single[]; "optional list": readonly string[]; flag: boolean };

type Parameters<Reads> =
  Reads extends Record<string, Reading>
    ? { readonly [Name in keyof Reads as Reads[Name] extends "list" ? Name : never]: readonly string[] } & {
        readonly [Name in keyof Reads as Reads[Name] extends "list" ? never : Name]?:
          | Optional[Exclude<Reads[Name], "list">]
          | null;
      }
    : Readonly<Record<string, Single>>;

type Read<Route extends HeraldRoute> = Readonly<Record<Places<Route["path"]>, Single>> & Parameters<Route["reads"]>;

export type HeraldRead<Name extends HeraldRouteName> = Read<(typeof HERALD_ROUTES)[Name]>;

const textsOf = (value: unknown): string[] => {
  if (value === undefined || value === null || value === false) return [];
  return Array.isArray(value) ? value.map(String) : [String(value)];
};

const listOf = (parameter: string, value: unknown): string[] => {
  const members = [...new Set(textsOf(value))];
  if (members.length === 0) throw new Error(`Herald needs at least one of ${parameter}`);
  return [members.join(",")];
};

const PLACES: Readonly<Record<string, RegExp>> = { id: /^[1-9]\d*$/, schema: /^.+$/ };

const placed = (place: string, value: unknown): string => {
  const text = String(value);
  if (!(PLACES[place] ?? /^\d+$/).test(text)) throw new Error(`Herald has no ${place} ${text}`);
  return encodeURIComponent(text);
};

const addressOf = (base: string, { path, reads }: HeraldRoute, read: object): URL => {
  const asked = new Map<string, unknown>(Object.entries(read));
  const address = new URL(base);
  const prefix = address.pathname.replace(/\/+$/, "");
  const target = path.replace(/:(\w+)/g, (_, place: string) => {
    const text = placed(place, asked.get(place));
    asked.delete(place);
    return text;
  });
  address.pathname = `${prefix}${target}`;
  address.search = "";
  address.hash = "";
  for (const [parameter, value] of asked) {
    const reading = typeof reads === "object" ? reads[parameter] : undefined;
    const isList = reading === "list" || (reading === "optional list" && value !== undefined && value !== null);
    for (const text of isList ? listOf(parameter, value) : textsOf(value)) address.searchParams.append(parameter, text);
  }
  return address;
};

export const heraldUrl = <Name extends HeraldRouteName>(base: string, name: Name, read: HeraldRead<Name>): string =>
  addressOf(base, HERALD_ROUTES[name], read).toString();

export const heraldStreamUrl = (base: string, read: Read<typeof HERALD_STREAM>): string => {
  const address = addressOf(base, HERALD_STREAM, read);
  if (!/^(http|ws)s?:$/.test(address.protocol))
    throw new Error(`Herald requires an HTTP or WebSocket URL; received ${address.protocol}`);
  address.protocol = address.protocol.replace("http", "ws");
  return address.toString();
};

interface NetworkAnswer {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

type Network<Answered = NetworkAnswer> = (url: string, init: RequestInit) => Promise<Answered>;

export interface HeraldReadOptions {
  network?: Network;
  timeoutMs?: number;
}

const errorCode = async (response: { json(): Promise<unknown> }): Promise<string | undefined> => {
  const body = (await response.json().catch(() => undefined)) as { error?: unknown } | undefined;
  return typeof body?.error === "string" ? body.error : undefined;
};

const READ_MS = 10_000;

async function answerOf<Name extends HeraldRouteName, Answered extends NetworkAnswer>(
  network: Network<Answered>,
  timeoutMs: number,
  base: string,
  name: Name,
  read: HeraldRead<Name>,
): Promise<Answered> {
  const url = heraldUrl(base, name, read);
  const response = await network(url, { signal: AbortSignal.timeout(timeoutMs), redirect: "manual" });
  if (!response.ok)
    throw new HeraldHttpError(`${url} answered ${response.status}`, response.status, await errorCode(response));
  return response;
}

export async function readHerald<Name extends HeraldRouteName>(
  base: string,
  name: Name,
  read: HeraldRead<Name>,
  { network = fetch, timeoutMs = READ_MS }: HeraldReadOptions = {},
): Promise<Answer<Name>> {
  const response = await answerOf(network, timeoutMs, base, name, read);
  return (await response.json()) as Answer<Name>;
}

export async function readHeraldText<Name extends HeraldRouteName>(
  base: string,
  name: Name,
  read: HeraldRead<Name>,
  timeoutMs: number,
): Promise<string> {
  const response = await answerOf(fetch, timeoutMs, base, name, read);
  return response.text();
}

const isFinalized = (error: unknown): boolean => error instanceof HeraldHttpError && error.code === "game_finalized";

export async function readGameRows(base: string, read: HeraldRead<"snapshot">): Promise<HeraldGameSnapshot> {
  try {
    return await readHerald(base, "snapshot", read);
  } catch (error) {
    if (!isFinalized(error)) throw error;
  }
  const review = await readHerald(base, "review", { id: read.id, actor: read.actor ?? read.owner ?? null });
  return { ...review, models: review.models.filter(({ model }) => read.models.includes(model)) };
}
