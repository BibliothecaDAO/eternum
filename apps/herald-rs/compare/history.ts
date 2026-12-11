import { SQL } from "bun";

type Herald = "ts" | "rs";

const HISTORY_TABLES = [
  {
    table: "herald_history_events",
    key: "transaction_hash || ':' || event_index",
    columns:
      "chain, world_address, model, game_id, block_number, transaction_hash, transaction_index, event_index, owner, entity_id, participants, entities, value",
  },
  {
    table: "herald_history_progress",
    key: "chain || ':' || world_address",
    columns: "chain, world_address, complete_through_block, frontier_ranks_through_block",
  },
  {
    table: "herald_frontier_day_ranks",
    key: "game_id || ':' || day_index",
    columns: "chain, world_address, game_id, day_index, confirmed_block, ranks",
  },
  {
    table: "herald_game_review_snapshots",
    key: "game_id::text",
    columns: "chain, world_address, game_id, confirmed_block, finalized, models",
  },
  {
    table: "herald_game_review_rows",
    key: "game_id || ':' || model_index || ':' || row_index",
    columns: "chain, world_address, game_id, model_index, row_index, model, fact, scope_keys, input_keys",
  },
];

export interface HistoryTables {
  rows: Record<string, number>;
  differences: string[];
}

async function tableRows(url: string, table: string, key: string, columns: string) {
  const sql = new SQL(url);
  try {
    const rows = await sql.unsafe(`SELECT ${key} AS key, row(${columns})::text AS row FROM ${table}`);
    return new Map<string, string>(rows.map(({ key, row }: { key: string; row: string }) => [key, row]));
  } finally {
    await sql.close();
  }
}

export async function compareHistoryTables(urls: Record<Herald, string>): Promise<HistoryTables> {
  const result: HistoryTables = { rows: {}, differences: [] };
  for (const { table, key, columns } of HISTORY_TABLES) {
    const [ts, rs] = await Promise.all([
      tableRows(urls.ts, table, key, columns),
      tableRows(urls.rs, table, key, columns),
    ]);
    result.rows[table] = ts.size;
    const unequal = [...new Set([...ts.keys(), ...rs.keys()])].filter((row) => ts.get(row) !== rs.get(row));
    if (unequal.length > 0)
      result.differences.push(
        `${table}: ${unequal.length} rows differ (ts ${ts.size}, rs ${rs.size}), e.g. ${unequal[0]}: ts ${(ts.get(unequal[0]!) ?? "none").slice(0, 300)} rs ${(rs.get(unequal[0]!) ?? "none").slice(0, 300)}`,
      );
  }
  return result;
}

export function historyPaths(base: string, owners: string[], entities: string[], aspects: number[]): string[] {
  const history = `${base}/history`;
  const paths = [
    history,
    `${history}?limit=1`,
    `${history}?limit=500`,
    `${history}?limit=0`,
    `${history}?offset=1`,
    `${history}?before=nope`,
    `${history}?model=StoryEvent&limit=50`,
    `${history}?model=BattleEvent`,
    `${history}?story=ExplorationReward&limit=50`,
    `${history}?story=SitePayout`,
    `${history}?entity_id=nope`,
    `${base}/stats`,
    `${base}/review/snapshot`,
    `${base}/days/0/ranks`,
    `${base}/days/1/ranks`,
    `${base}/days/99999999999/ranks`,
  ];
  for (const owner of owners.slice(0, 5)) paths.push(`${history}?owner=${owner}&limit=20`);
  if (owners.length > 1) paths.push(`${history}?owner=${owners[0]}&owner=${owners[1]}&limit=20`);
  for (const entity of entities.slice(0, 3)) paths.push(`${history}?entity_id=${BigInt(entity).toString()}`);
  for (const aspect of [...aspects, 999]) paths.push(`${history}?aspect=${aspect}&limit=20`);
  return paths;
}

export const STORY_PATHS = [
  "/history/story-events",
  "/history/story-events?after=0:0:0",
  "/history/story-events?after=0:0:0&limit=500",
  "/history/story-events?after=nope",
  "/history/story-events?limit=0",
  "/history/story-events?after=99999999999:0:0",
  "/games/999999/stats",
];

export function nextPagePath(path: string, body: unknown): string | undefined {
  if (!body || typeof body !== "object" || path.includes("before=")) return undefined;
  const { next_cursor: cursor } = body as { next_cursor?: unknown };
  const join = path.includes("?") ? "&" : "?";
  if (typeof cursor === "string") return `${path}${join}before=${cursor}`;
  if (path.startsWith("/history/story-events?after=0:0:0") && cursor && typeof cursor === "object") {
    const { block, transaction, event } = cursor as Record<string, number>;
    return path.replace("after=0:0:0", `after=${block}:${transaction}:${event}`);
  }
  return undefined;
}
