import tables from "../../../contracts/l3/world-native/schema/native-tables.json";
import { storyParticipants } from "../../../packages/core/src/client/story-participants";
import { HISTORY_PAGE_LIMIT, ROSTER_PAGE_LIMIT } from "../../../packages/core/src/sync/herald-http-limits";
import { canonical } from "./golden";
import type { Checkpoint } from "./processes";
import { everyPage, readQuery } from "./query";
import type { Facts } from "./routes";

type Model = Checkpoint["models"][number];
type Row = Record<string, unknown>;
type Filter = { name: "owner"; account: bigint } | { name: "aspect_members" };
type Holders = Record<"accounts" | "homes" | "armies" | "realms", Set<bigint>>;

const OWNER_SAMPLE = 3;
const HELD_SHARED_MODELS: Record<string, string> = {
  HomeAspect: "home",
  RaceMember: "entity_id",
  DeepArmy: "explorer_id",
  Seal: "account",
  AccountGlory: "account",
  AccountSkin: "account",
  EquippedSkin: "account",
};

interface Served {
  game: string;
  model: string;
  filter: Filter;
  status: number;
  body: { error?: string; filter?: string; models?: ({ rows: { key: string }[] } | string)[] };
}

const felt = (value: unknown) => BigInt(String(value));
const gameOf = (row: Row) => (row.game_id === undefined ? undefined : felt(row.game_id).toString());

function rowsOf(checkpoint: Checkpoint, model: string, game: string): { key: string; row: Row }[] {
  return ((checkpoint.models.find((entry: Model) => entry.model === model)?.rows ?? []) as Model["rows"])
    .map(({ entity_id, key, value }) => ({ key: entity_id, row: { ...key, ...value } as Row }))
    .filter(({ row }) => gameOf(row) === undefined || gameOf(row) === game);
}

function heldFields(model: string): { field: string; isAccount: boolean }[] {
  const shared = HELD_SHARED_MODELS[model];
  if (shared) return [{ field: shared, isAccount: shared === "account" }];
  const rule = (tables.syncScopes as unknown as Record<string, string | Record<string, unknown>>)[model];
  if (!rule || typeof rule === "string") return [];
  return ["owners", "entities", "realms", "homes", "realmTraits"].flatMap((set) =>
    ((rule[set] as string[] | undefined) ?? []).map((field) => ({ field, isAccount: set === "owners" })),
  );
}

function readOnce() {
  const known = new Map<string, unknown>();
  return <T>(name: string, compute: () => T): T => {
    if (!known.has(name)) known.set(name, compute());
    return known.get(name) as T;
  };
}

const isNarrowed = (model: string, filter: Filter) =>
  heldFields(model).some(
    ({ field, isAccount }) => filter.name === "owner" || (!isAccount && !["explorer_id", "realm_id"].includes(field)),
  );

function holdersOf(checkpoint: Checkpoint, game: string, filter: Filter): Holders {
  const structures = rowsOf(checkpoint, "Structure", game).map(({ row }) => row);
  if (filter.name === "aspect_members")
    return {
      accounts: new Set(),
      homes: new Set(rowsOf(checkpoint, "HomeAspect", game).map(({ row }) => felt(row.home))),
      armies: new Set(),
      realms: new Set(),
    };
  const owned = structures.filter((row) => felt(row.owner) === filter.account);
  const homes = new Set(owned.map((row) => felt(row.entity_id)));
  const armies = rowsOf(checkpoint, "ExplorerTroops", game).filter(({ row }) => homes.has(felt(row.owner)));
  return {
    accounts: new Set([filter.account]),
    homes,
    armies: new Set(armies.map(({ row }) => felt(row.explorer_id))),
    realms: new Set(owned.map((row) => felt((row.metadata as Row).realm_id))),
  };
}

function isHeld(row: Row, model: string, holders: Holders): boolean {
  return heldFields(model).some(({ field, isAccount }) => {
    const held = felt(row[field]);
    if (isAccount) return holders.accounts.has(held);
    if (field === "realm_id") return holders.realms.has(held);
    if (field === "explorer_id") return holders.armies.has(held);
    return holders.homes.has(held) || (field === "entity_id" && holders.armies.has(held));
  });
}

const filterQuery = (filter: Filter) =>
  filter.name === "owner" ? `owner=0x${filter.account.toString(16)}` : filter.name;

export async function actorOwnerDifferences(facts: Facts, base: string): Promise<string[]> {
  const read = async (path: string) => {
    const [answer] = ((await (await fetch(base + path)).json()) as { models: { rows: { key: string }[] }[] }).models;
    return answer!.rows.map(({ key }) => key);
  };
  const differences: string[] = [];
  for (const game of facts.games)
    for (const account of (facts.owners.get(game) ?? []).slice(0, OWNER_SAMPLE))
      for (const model of facts.clientModels.filter((name) =>
        isNarrowed(name, { name: "owner", account: BigInt(account) }),
      )) {
        const asked = `/games/${game}/snapshot?models=${model}`;
        const held = new Set(await read(`${asked}&owner=${account}`));
        const expected = (await read(`${asked}&actor=${account}`)).filter((key) => held.has(key));
        const found = await read(`${asked}&actor=${account}&owner=${account}`);
        if (String(found) !== String(expected))
          differences.push(`${asked} seen and held by ${account}: ${found.length} rows, expected ${expected.length}`);
      }
  return differences;
}

export async function readFiltered(facts: Facts, base: string): Promise<Served[]> {
  const served: Served[] = [];
  for (const game of facts.games) {
    const accounts = (facts.owners.get(game) ?? []).slice(0, OWNER_SAMPLE).map(BigInt);
    const filters: Filter[] = [
      ...accounts.map((account) => ({ name: "owner" as const, account })),
      { name: "aspect_members" },
    ];
    for (const filter of filters)
      for (const model of facts.clientModels) {
        const response = await fetch(`${base}/games/${game}/snapshot?models=${model}&${filterQuery(filter)}`);
        served.push({ game, model, filter, status: response.status, body: (await response.json()) as Served["body"] });
      }
  }
  return served;
}

export function filterDifferences(served: Served[], checkpoint: Checkpoint): { differences: string[]; rows: number } {
  let rows = 0;
  const read = readOnce();
  const differences = served.flatMap(({ game, model, filter, status, body }) => {
    const asked = `${model} of game ${game} by ${filterQuery(filter)}`;
    if (!isNarrowed(model, filter)) {
      const named = body.filter === filter.name && String(body.models) === model;
      return status === 400 && named
        ? []
        : [`${asked}: answered ${status} ${JSON.stringify(body).slice(0, 200)}, not a refusal naming both`];
    }
    const holders = read(`${game} ${filterQuery(filter)}`, () => holdersOf(checkpoint, game, filter));
    const expected = read(`${game} ${model}`, () => rowsOf(checkpoint, model, game))
      .filter(({ row }) => isHeld(row, model, holders))
      .map(({ key }) => key);
    const [answer] = (body.models ?? []) as { rows: { key: string }[] }[];
    const found = (answer?.rows ?? []).map(({ key }) => key);
    rows += found.length;
    return status === 200 && String(found) === String(expected.sort())
      ? []
      : [`${asked}: ${status} with ${found.length} rows, expected ${expected.length}`];
  });
  return { differences, rows };
}

type HistoryCase = [query: string, isExpected: (item: Item) => boolean];

interface Item {
  model: string;
  transaction_hash: string;
  event_index: number;
  value: Record<string, unknown>;
}

async function readHistory(base: string, game: string, query: string): Promise<Item[]> {
  const items: Item[] = [];
  let before: string | null = null;
  do {
    const response: Response = await fetch(
      `${base}/games/${game}/history?limit=${HISTORY_PAGE_LIMIT}&${query}${before === null ? "" : `&before=${before}`}`,
    );
    if (response.status !== 200)
      throw new Error(`history ${query} answered ${response.status} ${await response.text()}`);
    const page = (await response.json()) as { items: Item[]; next_cursor: string | null };
    items.push(...page.items);
    before = page.next_cursor;
  } while (before !== null);
  return items;
}

const places = (items: Item[]) => String(items.map((item) => `${item.transaction_hash}:${item.event_index}`));
const storyOf = ({ value }: Item) => Object.keys((value.story as object | undefined) ?? {})[0];
const tells = (item: Item, side: "owners" | "entities", held: Set<bigint>) =>
  storyParticipants(item.value)[side].some((participant) => held.has(BigInt(participant)));

const mostTold = (items: Item[], side: "owners" | "entities") => {
  const told = new Map<string, number>();
  for (const { value } of items)
    for (const participant of storyParticipants(value)[side]) told.set(participant, (told.get(participant) ?? 0) + 1);
  return [...told]
    .sort(([, left], [, right]) => right - left)
    .slice(0, OWNER_SAMPLE)
    .map(([participant]) => participant);
};

export async function historyFilterDifferences(
  facts: Facts,
  base: string,
): Promise<{ differences: string[]; filters: number }> {
  const game = facts.games[0]!;
  const every = await readHistory(base, game, "");
  const owners = mostTold(every, "owners");
  const told = every.find(
    (item) => storyOf(item) !== undefined && tells(item, "owners", new Set([BigInt(owners[0]!)])),
  )!;
  const cases: HistoryCase[] = [
    ...[...new Set(every.map(({ model }) => model))].map(
      (model): HistoryCase => [`model=${model}`, (item) => item.model === model],
    ),
    ...[...new Set(every.map(storyOf))]
      .filter((story) => story !== undefined)
      .map((story): HistoryCase => [`story=${story}`, (item) => storyOf(item) === story]),
    ...owners.map(
      (owner): HistoryCase => [`owner=${owner}`, (item) => tells(item, "owners", new Set([BigInt(owner)]))],
    ),
    [`owner=${owners[0]}&owner=${owners[1]}`, (item) => tells(item, "owners", new Set(owners.slice(0, 2).map(BigInt)))],
    [
      `owner=${owners[0]}&model=StoryEvent`,
      (item) => item.model === "StoryEvent" && tells(item, "owners", new Set([BigInt(owners[0]!)])),
    ],
    [
      `owner=${owners[0]}&story=${storyOf(told)}`,
      (item) => storyOf(item) === storyOf(told) && tells(item, "owners", new Set([BigInt(owners[0]!)])),
    ],
    ...mostTold(every, "entities").map(
      (entity): HistoryCase => [`entity_id=${entity}`, (item) => tells(item, "entities", new Set([BigInt(entity)]))],
    ),
  ];
  for (const aspect of facts.aspects) {
    const members = new Set((await readMembers(base, game, aspect)).map(BigInt));
    cases.push([`aspect=${aspect}`, (item) => tells(item, "owners", members)]);
  }
  const differences: string[] = [];
  for (const [query, isExpected] of cases) {
    const [found, expected] = [await readHistory(base, game, query), every.filter(isExpected)];
    if (expected.length === 0 || places(found) !== places(expected))
      differences.push(`history by ${query}: ${found.length} events, expected ${expected.length}`);
  }
  const subjects = [`owner=${owners[0]}`, `entity_id=${mostTold(every, "entities")[0]}`, `aspect=${facts.aspects[0]}`];
  for (const left of subjects)
    for (const query of subjects.slice(subjects.indexOf(left) + 1).map((right) => `${left}&${right}`)) {
      const { status } = await fetch(`${base}/games/${game}/history?${query}`);
      if (status !== 400) differences.push(`history by ${query}: answered ${status}, not a refusal of two subjects`);
    }
  const stats = (await (await fetch(`${base}/games/${game}/stats`)).json()) as object;
  for (const [figure, expected] of Object.entries(activityOf(every)))
    if (!Bun.deepEquals(stats[figure as keyof typeof stats], expected))
      differences.push(
        `stats ${figure}: ${JSON.stringify(stats[figure as keyof typeof stats])}, the events count ${JSON.stringify(expected)}`,
      );
  return { differences, filters: cases.length };
}

function activityOf(items: Item[]) {
  const told = new Map<string, Set<string>>();
  for (const { value, transaction_hash } of items) {
    if (value.timestamp === undefined) continue;
    const day = new Date(Number(value.timestamp) * 1_000).toISOString().slice(0, 10);
    told.set(day, (told.get(day) ?? new Set()).add(transaction_hash));
  }
  const days = [...told]
    .map(([day, { size }]) => ({ day, transactions: size }))
    .sort((a, b) => (a.day < b.day ? -1 : 1));
  return {
    transactions: { total: days.reduce((sum, { transactions }) => sum + transactions, 0), days },
    tiles_explored: items.filter((item) => storyOf(item) === "ExplorationReward").length,
    battles: items.filter(({ model }) => model === "BattleEvent").length,
  };
}

async function readMembers(base: string, game: string, aspect: number): Promise<string[]> {
  const owners: string[] = [];
  for (;;) {
    const page = `limit=${ROSTER_PAGE_LIMIT}&offset=${owners.length}`;
    const response = await fetch(`${base}/games/${game}/aspects/${aspect}/members?${page}`);
    const { members, total } = (await response.json()) as { members: { owner: string }[]; total: number };
    owners.push(...members.map(({ owner }) => owner));
    if (members.length === 0 || owners.length >= total) return owners;
  }
}

export async function parameterDifferences(base: string): Promise<{ differences: string[]; routes: number }> {
  const { routes } = (await (await fetch(`${base}/nowhere`)).json()) as { routes: string[] };
  const differences: string[] = [];
  for (const route of [...routes, "/games/:id"]) {
    const path = route.replace(/:[a-z_]+/g, "1");
    const known = route.endsWith("/query") ? "model=Structure&" : "";
    for (const [asked, parameter] of [
      [`${path}?${known}ownr=0x1`, "ownr"],
      [`${path}?${known}actor=0x1&actor=0x2`, "actor"],
    ] as const) {
      const controller = new AbortController();
      const headers = route === "/games/:id" ? { connection: "Upgrade", upgrade: "websocket" } : undefined;
      const response = await fetch(base + asked, { headers, signal: controller.signal });
      const text = response.status === 400 ? await response.text() : "";
      controller.abort();
      if (!text.includes(`"${parameter}"`))
        differences.push(
          `${asked}: answered ${response.status} ${text.slice(0, 100)}, not a refusal naming ${parameter}`,
        );
    }
  }
  return { differences, routes: routes.length + 1 };
}

interface Queried {
  game: string;
  model: string;
  asked: Row;
  keys: string[];
}

async function queryFilters(base: string, game: string, model: string, key: string): Promise<Record<string, string>[]> {
  const { body } = await readQuery(base, `/games/${game}/query?model=${model}&no_such_field=1`, model);
  const { keys = [], fields = [] } = body as { keys?: string[]; fields?: string[] };
  const parts = key.split(":").slice(-keys.length);
  const prefixes = keys.map((_, last) =>
    Object.fromEntries(keys.slice(0, last + 1).map((name, at) => [name, parts[at]!])),
  );
  return [...prefixes, ...fields.map((field) => ({ [field]: "" }))];
}

export async function readQueried(facts: Facts, base: string): Promise<Queried[]> {
  const read = async (game: string, model: string): Promise<Queried[]> => {
    const { rows } = await everyPage(base, game, model);
    const middle = rows[rows.length >> 1];
    if (!middle) return [];
    const queried: Queried[] = [];
    for (const filters of await queryFilters(base, game, model, String(middle.key))) {
      const asked = Object.fromEntries(Object.keys(filters).map((field) => [field, middle.value[field]]));
      const filter = Object.entries(filters)
        .map(([field, part]) => `&${field}=${part || middle.value[field]}`)
        .join("");
      const answer = await everyPage(base, game, model, filter);
      queried.push({ game, model, asked, keys: answer.rows.map(({ key }) => String(key)) });
    }
    return queried;
  };
  const asked = facts.games.flatMap((game) => facts.clientModels.map((model) => read(game, model)));
  return (await Promise.all(asked)).flat();
}

export function queryFilterDifferences(queried: Queried[], checkpoint: Checkpoint): string[] {
  const read = readOnce();
  return queried.flatMap(({ game, model, asked, keys }) => {
    const expected = read(`${game} ${model}`, () => rowsOf(checkpoint, model, game))
      .filter(({ row }) => Object.entries(asked).every(([field, value]) => String(row[field]) === String(value)))
      .map(({ key }) => key)
      .sort();
    return expected.length > 0 && String(keys) === String(expected)
      ? []
      : [`query ${game} ${model} by ${JSON.stringify(asked)}: ${keys.length} rows, expected ${expected.length}`];
  });
}

export async function buyerDifferences(facts: Facts, base: string): Promise<string[]> {
  const read = async (path: string) =>
    ((await (await fetch(base + path)).json()) as { purchases: { id: string; buyer: string }[] }).purchases;
  const differences: string[] = [];
  for (const game of facts.games) {
    const every = await read(`/games/${game}/gift-seals`);
    for (const buyer of facts.buyers.get(game) ?? []) {
      const expected = every.filter((purchase) => felt(purchase.buyer) === felt(buyer));
      const found = await read(`/games/${game}/gift-seals?buyer=${buyer}`);
      if (expected.length === 0 || canonical(found) !== canonical(expected))
        differences.push(`gift seals of game ${game} by ${buyer}: ${found.length}, expected ${expected.length}`);
    }
  }
  return differences;
}
