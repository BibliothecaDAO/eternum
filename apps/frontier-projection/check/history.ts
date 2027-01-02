import type { Answers } from "./golden";
import { moveHistory, openDatabase, startHerald, type World } from "./processes";

const HISTORY_TABLES = [
  {
    table: "herald_history_events",
    key: "transaction_hash || ':' || event_index",
    columns:
      "chain, world_address, model, game_id, block_number, transaction_hash, transaction_index, event_index, value",
  },
  {
    table: "herald_history_subjects",
    key: "subject || ':' || block_number || ':' || transaction_index || ':' || event_index",
    columns: "chain, world_address, game_id, subject, kind, block_number, transaction_index, event_index",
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

export async function readHistoryTables(url: string): Promise<Record<string, [string, string][]>> {
  const sql = openDatabase(url);
  const tables: Record<string, [string, string][]> = {};
  try {
    for (const { table, key, columns } of HISTORY_TABLES) {
      const rows = await sql.unsafe(`SELECT ${key} AS key, row(${columns})::text AS row FROM ${table}`);
      tables[table] = (rows as { key: string; row: string }[]).map(({ key, row }) => [key, row]);
    }
  } finally {
    await sql.close();
  }
  return tables;
}

export async function recordHistoryTables(answers: Answers, phase: string, url: string) {
  const tables = await readHistoryTables(url);
  for (const [table, rows] of Object.entries(tables))
    for (const [key, row] of rows) answers.record(`${phase} table ${table}`, key, row);
  return Object.fromEntries(Object.entries(tables).map(([table, rows]) => [table, rows.length]));
}

const LAYOUT_BEFORE_SUBJECTS = `
  ALTER TABLE herald_history_events ADD COLUMN owner TEXT, ADD COLUMN entity_id NUMERIC,
    ADD COLUMN participants TEXT[] NOT NULL DEFAULT '{}', ADD COLUMN entities TEXT[] NOT NULL DEFAULT '{}';
  UPDATE herald_history_events AS event SET participants = named.accounts, entities = named.ids
  FROM (
    SELECT block_number, transaction_index, event_index,
           array_remove(array_agg(CASE WHEN subject LIKE '0x%' THEN subject END), NULL) AS accounts,
           array_remove(array_agg(CASE WHEN subject NOT LIKE '0x%' THEN subject END), NULL) AS ids
    FROM herald_history_subjects GROUP BY 1, 2, 3
  ) AS named
  WHERE (event.block_number, event.transaction_index, event.event_index)
      = (named.block_number, named.transaction_index, named.event_index);
  DROP TABLE herald_history_subjects`;

export async function movedHistoryDifferences(world: World, last: number): Promise<string[]> {
  const sql = openDatabase(world.databaseUrl);
  const subjects = async () =>
    (await sql`SELECT row(subject.*)::text AS row FROM herald_history_subjects AS subject ORDER BY row`).map(
      ({ row }: { row: string }) => row,
    );
  try {
    const expected = await subjects();
    const differs = async (when: string) =>
      Bun.deepEquals(await subjects(), expected) ? [] : [`the moved history is not the recorded one ${when}`];
    await sql.unsafe(LAYOUT_BEFORE_SUBJECTS);
    await moveHistory(world.databaseUrl);
    const filled = await differs("after move-history");
    await sql`DELETE FROM herald_history_subjects
      WHERE block_number >= (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY block_number) FROM herald_history_subjects)`;
    const herald = startHerald("history-move", world);
    try {
      await herald.untilConfirmed(last);
    } finally {
      await herald.stop("SIGKILL");
    }
    const again = await moveHistory(world.databaseUrl);
    return [
      ...(expected.length === 0 ? ["no recorded event names a player or an entity"] : []),
      ...filled,
      ...(await differs("after the first start")),
      ...(again.includes('"moved":false') ? [] : ["move-history moves a history that is already moved"]),
    ];
  } finally {
    await sql.close();
  }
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
