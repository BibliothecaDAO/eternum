import {
  encodeStoryHistoryCursor,
  endOfStoryBlock,
  parseStoryHistoryCursor,
  type StoryHistoryCursor,
  type HeraldStoryHistoryPage,
} from "@bibliothecadao/eternum/game-sync";
import { Client, Pool, type ClientBase, type PoolClient } from "pg";

import type {
  HeraldGameSnapshot,
  HeraldHistoryPage,
  HeraldHistoryEvent,
  HeraldFrontierDayRanks,
  HeraldGameActivity,
} from "@bibliothecadao/eternum/game-sync";

import { readExpeditionRules } from "@bibliothecadao/eternum/expeditions";
import {
  deriveGameSyncScope,
  gameSyncRowKeys,
  gameSyncScopeKeys,
  SCOPE_RULE_MODELS,
  scopeInputKeys,
} from "@bibliothecadao/eternum/game-sync-models";

import { awaitIo } from "./head-phases";
import { normalizeFelt, toJsonValue } from "./model-registry";
import type { DecodedRecord, DecodedWorldEvent } from "./types";
import { FRONTIER_REWARD_STORIES } from "./native/frontier-rewards";
import { normalizeArchivedTroopValues } from "./native/release-definition";

export interface HistoryCodec {
  storyModels: readonly string[];
  participants?: (value: Record<string, unknown>) => { owners: string[]; entities: string[] };
}

interface StoredHistoryEvent {
  block_number: number;
  entity_id: string | null;
  event_index: number;
  game_id: string;
  model: string;
  owner: string | null;
  participants: string[];
  entities: string[];
  transaction_hash: string;
  transaction_index: number;
  value: Record<string, unknown>;
}

export interface HistoryQuery {
  before?: StoryHistoryCursor;
  entityId?: string;
  gameId: string;
  limit: number;
  model?: string;
  story?: string;
  owner?: string | readonly string[];
}

const REVIEW_ROWS_PER_WRITE = 5_000;
const SHARED_REVIEW_KEY = "shared";

const REVIEW_SCHEMA = `
  CREATE TABLE IF NOT EXISTS herald_game_review_snapshots (
    chain TEXT NOT NULL,
    world_address TEXT NOT NULL,
    game_id NUMERIC NOT NULL,
    confirmed_block BIGINT NOT NULL,
    frozen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (chain, world_address, game_id)
  );
  ALTER TABLE herald_game_review_snapshots ADD COLUMN IF NOT EXISTS finalized BOOLEAN NOT NULL DEFAULT false;
  ALTER TABLE herald_game_review_snapshots ADD COLUMN IF NOT EXISTS models TEXT[] NOT NULL DEFAULT '{}';
  CREATE TABLE IF NOT EXISTS herald_game_review_rows (
    chain TEXT NOT NULL,
    world_address TEXT NOT NULL,
    game_id NUMERIC NOT NULL,
    model_index INTEGER NOT NULL,
    row_index INTEGER NOT NULL,
    model TEXT NOT NULL,
    fact JSONB NOT NULL,
    scope_keys TEXT[] NOT NULL,
    input_keys TEXT[] NOT NULL,
    PRIMARY KEY (chain, world_address, game_id, model_index, row_index)
  );
  CREATE INDEX IF NOT EXISTS herald_game_review_scope ON herald_game_review_rows USING GIN (scope_keys) WITH (fastupdate = off);
  CREATE INDEX IF NOT EXISTS herald_game_review_inputs ON herald_game_review_rows USING GIN (input_keys) WITH (fastupdate = off);
`;

type ReviewModels = HeraldGameSnapshot["models"];

type ReviewFact = ReviewModels[number]["rows"][number];

interface ReviewRow {
  model_index: number;
  row_index: number;
  model: string;
  fact: ReviewFact;
  scope_keys: string[];
  input_keys: string[];
}

function* reviewRowWrites(snapshot: HeraldGameSnapshot): Generator<ReviewRow[]> {
  const rules = (model: string) => snapshot.models.find((entry) => entry.model === model)?.rows[0]?.value;
  const spacing = readExpeditionRules(rules, Number(snapshot.game_id))?.spacing;
  for (const [modelIndex, { model, rows }] of snapshot.models.entries())
    for (let start = 0; start < rows.length; start += REVIEW_ROWS_PER_WRITE)
      yield rows.slice(start, start + REVIEW_ROWS_PER_WRITE).map((fact, offset) => {
        const keys = gameSyncRowKeys(model, fact.value, spacing);
        return {
          model_index: modelIndex,
          row_index: start + offset,
          model,
          fact,
          scope_keys: keys === "shared" ? [SHARED_REVIEW_KEY] : keys,
          input_keys: scopeInputKeys(model, fact.value, spacing).map((key) => inputKey(model, key)),
        };
      });
}

const inputKey = (model: string, key: string) => `${model}|${key}`;

export interface ReviewSelection {
  actor?: string;
  visit?: string;
}

export class ReviewScopeError extends Error {}

const scopeFailure = (error: unknown) => new ReviewScopeError(error instanceof Error ? error.message : String(error));

const reviewScopeReader = (found: ReadonlyMap<string, readonly ReviewFact[]>, missing: Set<string>) =>
  ((model, _spacing, keys) => {
    const rows = new Map<string, ReviewFact>();
    for (const key of keys) {
      const hits = found.get(inputKey(model, key));
      if (!hits) missing.add(inputKey(model, key));
      for (const row of hits ?? []) rows.set(row.key, row);
    }
    return [...rows.values()];
  }) satisfies Parameters<typeof deriveGameSyncScope>[3];

const scopedReview = (models: readonly string[], rows: readonly Pick<ReviewRow, "model" | "fact">[]): ReviewModels => {
  const byModel = new Map<string, ReviewModels[number]["rows"]>(models.map((model) => [model, []]));
  for (const { model, fact } of rows) byModel.get(model)!.push(fact);
  return models.map((model) => ({ model, rows: byModel.get(model)! }));
};

const scalarString = (value: unknown): string | null => {
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "bigint") return null;
  try {
    return BigInt(value).toString();
  } catch {
    return null;
  }
};

const addressString = (value: unknown): string | null => {
  const scalar = scalarString(value);
  return scalar === null ? null : normalizeFelt(scalar);
};

const jsonRecord = (value: unknown): Record<string, unknown> => {
  const converted = toJsonValue(value);
  if (typeof converted !== "object" || converted === null || Array.isArray(converted)) {
    throw new Error("Herald history event did not serialize to an object");
  }
  return converted as Record<string, unknown>;
};

/** The same receipt shape feeds durable history and boundary read models during replay. */
export const historyEventOf = (event: DecodedWorldEvent): HeraldHistoryEvent | null => {
  if (event.kind !== "event" || event.position.blockNumber === null) return null;
  const gameId = scalarString(event.key.game_id);
  if (!gameId) return null;
  return {
    block_number: event.position.blockNumber,
    event_index: event.position.eventIndex,
    game_id: gameId,
    model: event.model.name,
    transaction_hash: normalizeFelt(event.position.transactionHash),
    transaction_index: event.position.transactionIndex,
    value: jsonRecord({ ...event.key, ...event.value }),
  };
};

const storedHistoryEvent = (event: DecodedWorldEvent, codec: HistoryCodec): StoredHistoryEvent | null => {
  const stored = historyEventOf(event);
  if (!stored) return null;
  const participants = codec.participants?.(stored.value);
  return {
    ...stored,
    entity_id: scalarString(stored.value.entity_id),
    owner: addressString(stored.value.owner),
    participants: participants?.owners ?? [],
    entities: participants?.entities ?? [],
  };
};

export class HistoryStore {
  private readonly pool: Pool;
  private readonly frozenReviews = new Set<string>();

  constructor(
    private readonly databaseUrl: string,
    private readonly chain: string,
    private readonly worldAddress: string,
    private readonly codec: HistoryCodec,
  ) {
    this.pool = new Pool({ connectionString: databaseUrl, max: 2 });
  }

  public async initialize(): Promise<void> {
    await awaitIo(
      this.pool.query(`
      CREATE TABLE IF NOT EXISTS herald_history_events (
        chain TEXT NOT NULL,
        world_address TEXT NOT NULL,
        model TEXT NOT NULL,
        game_id NUMERIC NOT NULL,
        block_number BIGINT NOT NULL,
        transaction_hash TEXT NOT NULL,
        transaction_index INTEGER NOT NULL,
        event_index INTEGER NOT NULL,
        owner TEXT,
        entity_id NUMERIC,
        value JSONB NOT NULL,
        PRIMARY KEY (chain, world_address, transaction_hash, event_index)
      );
      ALTER TABLE herald_history_events ADD COLUMN IF NOT EXISTS participants TEXT[] NOT NULL DEFAULT '{}';
      ALTER TABLE herald_history_events ADD COLUMN IF NOT EXISTS entities TEXT[] NOT NULL DEFAULT '{}';
      CREATE INDEX IF NOT EXISTS herald_history_participants ON herald_history_events USING GIN (participants);
      CREATE INDEX IF NOT EXISTS herald_history_entities ON herald_history_events USING GIN (entities);
      CREATE INDEX IF NOT EXISTS herald_history_game_position
        ON herald_history_events (chain, world_address, game_id, block_number DESC, transaction_index DESC, event_index DESC);
      CREATE INDEX IF NOT EXISTS herald_history_game_model_position
        ON herald_history_events (chain, world_address, game_id, model, block_number DESC, transaction_index DESC, event_index DESC);
      CREATE INDEX IF NOT EXISTS herald_history_story_position
        ON herald_history_events (chain, world_address, block_number, transaction_index, event_index)
        WHERE model = 'StoryEvent';
      CREATE INDEX IF NOT EXISTS herald_history_story_variant
        ON herald_history_events USING GIN ((value->'story'));
      CREATE INDEX IF NOT EXISTS herald_history_game_owner_position
        ON herald_history_events (chain, world_address, game_id, owner, block_number DESC, transaction_index DESC, event_index DESC);
      CREATE INDEX IF NOT EXISTS herald_history_game_entity_position
        ON herald_history_events (chain, world_address, game_id, entity_id, block_number DESC, transaction_index DESC, event_index DESC);

      CREATE TABLE IF NOT EXISTS herald_history_progress (
        chain TEXT NOT NULL,
        world_address TEXT NOT NULL,
        complete_through_block BIGINT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (chain, world_address)
      );

      ALTER TABLE herald_history_progress ADD COLUMN IF NOT EXISTS frontier_ranks_through_block BIGINT;
      CREATE TABLE IF NOT EXISTS herald_frontier_day_ranks (
        chain TEXT NOT NULL,
        world_address TEXT NOT NULL,
        game_id NUMERIC NOT NULL,
        day_index INTEGER NOT NULL,
        confirmed_block BIGINT NOT NULL,
        ranks JSONB NOT NULL,
        PRIMARY KEY (chain, world_address, game_id, day_index)
      );

      DROP TABLE IF EXISTS herald_game_transactions;

      ${REVIEW_SCHEMA}
    `),
    );
    await this.moveWholeReviews();
    const frozen = await awaitIo(
      this.pool.query<{ game_id: string }>(
        `SELECT game_id::text FROM herald_game_review_snapshots WHERE chain = $1 AND world_address = $2 AND finalized`,
        [this.chain, this.worldAddress],
      ),
    );
    for (const { game_id } of frozen.rows) this.frozenReviews.add(game_id);
  }

  private async moveWholeReviews(): Promise<void> {
    const column = await awaitIo(
      this.pool.query(
        `SELECT 1 FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'herald_game_review_snapshots' AND column_name = 'snapshot'`,
      ),
    );
    if (column.rows.length === 0) return;
    await awaitIo(this.pool.query(`ALTER TABLE herald_game_review_snapshots ALTER COLUMN snapshot DROP NOT NULL`));
    const whole = await awaitIo(
      this.pool.query<{ game_id: string }>(
        `SELECT game_id::text AS game_id FROM herald_game_review_snapshots
       WHERE chain = $1 AND world_address = $2 AND finalized ORDER BY game_id`,
        [this.chain, this.worldAddress],
      ),
    );
    for (const { game_id } of whole.rows) {
      const review = await awaitIo(
        this.pool.query<{ snapshot: HeraldGameSnapshot }>(
          `SELECT snapshot FROM herald_game_review_snapshots WHERE chain = $1 AND world_address = $2 AND game_id = $3`,
          [this.chain, this.worldAddress, game_id],
        ),
      );
      await this.writeReview({ ...review.rows[0]!.snapshot, game_id });
    }
    await awaitIo(this.pool.query(`ALTER TABLE herald_game_review_snapshots DROP COLUMN snapshot`));
  }

  public async appendEvents(
    events: readonly DecodedWorldEvent[],
    completeThroughBlock?: number,
    frontierDays?: readonly HeraldFrontierDayRanks[],
  ): Promise<void> {
    const rows = events.flatMap((event) => {
      const stored = storedHistoryEvent(event, this.codec);
      return stored ? [stored] : [];
    });
    if (rows.length === 0 && completeThroughBlock === undefined && !frontierDays?.length) return;

    const client = await awaitIo(this.pool.connect());
    try {
      await awaitIo(client.query("BEGIN"));
      await this.insertNewHistory(client, rows);
      await this.insertFrontierDays(client, frontierDays ?? []);
      if (completeThroughBlock !== undefined) {
        await this.advanceHistoryProgress(client, completeThroughBlock);
        if (frontierDays !== undefined) await this.advanceFrontierRanksProgress(client, completeThroughBlock);
      }
      await awaitIo(client.query("COMMIT"));
    } catch (error) {
      await awaitIo(client.query("ROLLBACK"));
      throw error;
    } finally {
      client.release();
    }
  }

  private async insertFrontierDays(client: PoolClient, days: readonly HeraldFrontierDayRanks[]) {
    for (const day of days) {
      await awaitIo(
        client.query(
          `INSERT INTO herald_frontier_day_ranks (chain, world_address, game_id, day_index, confirmed_block, ranks)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb) ON CONFLICT DO NOTHING`,
          [this.chain, this.worldAddress, day.game_id, day.day_index, day.confirmed_block, JSON.stringify(day)],
        ),
      );
    }
  }

  private async advanceFrontierRanksProgress(client: PoolClient, block: number) {
    await awaitIo(
      client.query(
        `UPDATE herald_history_progress SET frontier_ranks_through_block = GREATEST(frontier_ranks_through_block, $3)
       WHERE chain = $1 AND world_address = $2`,
        [this.chain, this.worldAddress, block],
      ),
    );
  }

  private async insertNewHistory(client: PoolClient, rows: StoredHistoryEvent[]) {
    if (rows.length === 0) return;
    await awaitIo(
      client.query(
        `INSERT INTO herald_history_events (
             chain, world_address, model, game_id, block_number, transaction_hash,
             transaction_index, event_index, owner, entity_id, participants, entities, value
           )
           SELECT $1, $2, row.model, row.game_id::numeric, row.block_number, row.transaction_hash,
                  row.transaction_index, row.event_index, row.owner, row.entity_id::numeric, row.participants, row.entities, row.value
           FROM jsonb_to_recordset($3::jsonb) AS row(
             model text, game_id text, block_number bigint, transaction_hash text,
             transaction_index integer, event_index integer, owner text, entity_id text, participants text[], entities text[], value jsonb
           )
           ON CONFLICT DO NOTHING`,
        [this.chain, this.worldAddress, JSON.stringify(rows)],
      ),
    );
  }

  private async advanceHistoryProgress(client: PoolClient, completeThroughBlock: number): Promise<void> {
    await awaitIo(
      client.query(
        `INSERT INTO herald_history_progress (chain, world_address, complete_through_block, updated_at)
           VALUES ($1, $2, $3, now())
           ON CONFLICT (chain, world_address) DO UPDATE
           SET complete_through_block = GREATEST(
                 herald_history_progress.complete_through_block,
                 EXCLUDED.complete_through_block
               ),
               updated_at = now()`,
        [this.chain, this.worldAddress, completeThroughBlock],
      ),
    );
  }

  public isReviewFrozen(gameId: string): boolean {
    return this.frozenReviews.has(gameId);
  }

  public async freezeReviewSnapshot(gameId: string, createSnapshot: () => Promise<HeraldGameSnapshot>): Promise<void> {
    if (this.frozenReviews.has(gameId)) return;
    const snapshot = await createSnapshot();
    if (snapshot.game_id !== gameId) throw new Error("Review snapshot game mismatch");
    await this.writeReview(snapshot);
    this.frozenReviews.add(gameId);
  }

  private async writeReview(snapshot: HeraldGameSnapshot): Promise<void> {
    const game = [this.chain, this.worldAddress, snapshot.game_id];
    const client = new Client({ connectionString: this.databaseUrl });
    client.on("error", (error) =>
      console.error(JSON.stringify({ event: "herald_review_freeze_connection_lost", error: error.message })),
    );
    await awaitIo(client.connect());
    try {
      await awaitIo(client.query("BEGIN"));
      await awaitIo(
        client.query(
          `DELETE FROM herald_game_review_rows WHERE chain = $1 AND world_address = $2 AND game_id = $3`,
          game,
        ),
      );
      for (const rows of reviewRowWrites(snapshot)) await this.insertReviewRows(client, game, rows);
      await this.markReviewFrozen(client, snapshot);
      await awaitIo(client.query("COMMIT"));
      await awaitIo(client.query("ANALYZE herald_game_review_rows"));
    } catch (error) {
      await awaitIo(client.query("ROLLBACK"));
      throw error;
    } finally {
      await client.end();
    }
  }

  private async insertReviewRows(client: ClientBase, game: string[], rows: readonly ReviewRow[]): Promise<void> {
    await awaitIo(
      client.query(
        `INSERT INTO herald_game_review_rows
         (chain, world_address, game_id, model_index, row_index, model, fact, scope_keys, input_keys)
       SELECT $1, $2, $3, row.model_index, row.row_index, row.model, row.fact, row.scope_keys, row.input_keys
       FROM jsonb_to_recordset($4::jsonb)
         AS row(model_index integer, row_index integer, model text, fact jsonb, scope_keys text[], input_keys text[])`,
        [...game, JSON.stringify(rows)],
      ),
    );
  }

  private async markReviewFrozen(client: ClientBase, snapshot: HeraldGameSnapshot): Promise<void> {
    await awaitIo(
      client.query(
        `INSERT INTO herald_game_review_snapshots (chain, world_address, game_id, confirmed_block, models, finalized)
       VALUES ($1, $2, $3, $4, $5, true)
       ON CONFLICT (chain, world_address, game_id) DO UPDATE
       SET confirmed_block = EXCLUDED.confirmed_block, models = EXCLUDED.models, finalized = true, frozen_at = now()`,
        [
          this.chain,
          this.worldAddress,
          snapshot.game_id,
          snapshot.confirmed_block,
          snapshot.models.map(({ model }) => model),
        ],
      ),
    );
  }

  private async reviewScopeKeys(gameId: string, { actor, visit }: ReviewSelection): Promise<ReadonlySet<string>> {
    const rules = await this.reviewRules(gameId);
    const first = (model: string) => rules.get(model)?.value;
    const end = Number(first("GameRegistry")?.end_at);
    let expedition: ReturnType<typeof readExpeditionRules>;
    try {
      expedition = readExpeditionRules(first, Number(gameId));
    } catch (error) {
      throw scopeFailure(error);
    }
    const found = new Map<string, ReviewFact[]>();
    for (;;) {
      const missing = new Set<string>();
      let scope: ReturnType<typeof deriveGameSyncScope> | undefined;
      try {
        scope = deriveGameSyncScope(actor, end, expedition, reviewScopeReader(found, missing), visit);
      } catch (error) {
        if (missing.size === 0) throw scopeFailure(error);
      }
      if (missing.size === 0) return gameSyncScopeKeys(scope!);
      await this.readScopeInputs(gameId, missing, found);
    }
  }

  private async reviewRules(gameId: string): Promise<Map<string, ReviewFact>> {
    const rows = await awaitIo(
      this.pool.query<Pick<ReviewRow, "model" | "fact">>(
        `SELECT DISTINCT ON (model) model, fact FROM herald_game_review_rows
       WHERE chain = $1 AND world_address = $2 AND game_id = $3 AND model = ANY($4::text[])
       ORDER BY model, row_index`,
        [this.chain, this.worldAddress, gameId, SCOPE_RULE_MODELS],
      ),
    );
    return new Map(rows.rows.map(({ model, fact }) => [model, fact]));
  }

  private async readScopeInputs(gameId: string, keys: ReadonlySet<string>, found: Map<string, ReviewFact[]>) {
    const rows = await awaitIo(
      this.pool.query<Pick<ReviewRow, "fact" | "input_keys">>(
        `SELECT fact, input_keys FROM herald_game_review_rows
       WHERE chain = $1 AND world_address = $2 AND game_id = $3 AND input_keys && (SELECT $4::text[])
       ORDER BY model_index, row_index`,
        [this.chain, this.worldAddress, gameId, [...keys]],
      ),
    );
    for (const key of keys) found.set(key, []);
    for (const { fact, input_keys } of rows.rows) for (const key of input_keys) found.get(key)?.push(fact);
  }

  public async reviewSnapshot(gameId: string, selection: ReviewSelection = {}): Promise<HeraldGameSnapshot | null> {
    const review = await awaitIo(
      this.pool.query<{ game_id: string; confirmed_block: string; models: string[] }>(
        `SELECT game_id::text AS game_id, confirmed_block::text AS confirmed_block, models
       FROM herald_game_review_snapshots
       WHERE chain = $1 AND world_address = $2 AND game_id = $3 AND finalized`,
        [this.chain, this.worldAddress, gameId],
      ),
    );
    const frozen = review.rows[0];
    if (!frozen) return null;
    const scopeKeys = await this.reviewScopeKeys(gameId, selection);
    const rows = await awaitIo(
      this.pool.query<Pick<ReviewRow, "model" | "fact">>(
        `SELECT model, fact
       FROM herald_game_review_rows
       WHERE chain = $1 AND world_address = $2 AND game_id = $3 AND scope_keys && (SELECT $4::text[])
       ORDER BY model_index, row_index`,
        [this.chain, this.worldAddress, gameId, [SHARED_REVIEW_KEY, ...scopeKeys]],
      ),
    );
    return normalizeArchivedTroopValues({
      game_id: frozen.game_id,
      confirmed_block: Number(frozen.confirmed_block),
      models: scopedReview(frozen.models, rows.rows),
    });
  }

  public async historyProgress(requireFrontierRanks = false): Promise<number | null> {
    const result = await awaitIo(
      this.pool.query<{ complete_through_block: string }>(
        `SELECT ${requireFrontierRanks ? "frontier_ranks_through_block" : "complete_through_block"} AS complete_through_block
       FROM herald_history_progress
       WHERE chain = $1 AND world_address = $2`,
        [this.chain, this.worldAddress],
      ),
    );
    const value = result.rows[0]?.complete_through_block;
    return value == null ? null : Number(value);
  }

  public async frontierDayRanks(
    gameId: string,
    dayIndex: number,
    confirmedBlock: number,
  ): Promise<HeraldFrontierDayRanks | null> {
    const complete = await this.historyProgress(true);
    if (complete === null || complete < confirmedBlock) throw new Error("Frontier closing ranks are incomplete");
    const result = await awaitIo(
      this.pool.query<{ ranks: HeraldFrontierDayRanks }>(
        `SELECT ranks FROM herald_frontier_day_ranks WHERE chain = $1 AND world_address = $2
       AND game_id = $3 AND day_index = $4 AND confirmed_block < $5`,
        [this.chain, this.worldAddress, gameId, dayIndex, confirmedBlock],
      ),
    );
    return result.rows[0]?.ranks ?? null;
  }

  /** Confirmed season rewards use the existing deduplicated receipt history, never current site rows. */
  public async frontierHistory(gameId: string, confirmedBlock: number): Promise<HeraldHistoryEvent[]> {
    const complete = await this.historyProgress();
    if (complete === null || complete < confirmedBlock) throw new Error("Frontier history is incomplete");
    const result = await awaitIo(
      this.pool.query<HeraldHistoryEvent>(
        `SELECT block_number::integer, transaction_index, event_index, game_id::text,
              model, transaction_hash, value
       FROM herald_history_events
       WHERE chain = $1 AND world_address = $2 AND game_id = $3 AND block_number <= $4
         AND model = 'StoryEvent' AND value->'story' ?| $5::text[]
       ORDER BY block_number, transaction_index, event_index`,
        [this.chain, this.worldAddress, gameId, confirmedBlock, FRONTIER_REWARD_STORIES],
      ),
    );
    return result.rows.map((row) => ({ ...row, value: normalizeArchivedTroopValues(row.value) }));
  }

  public async gameActivity(gameId: string): Promise<HeraldGameActivity> {
    const days = await awaitIo(
      this.pool.query<{ day: string; transactions: string }>(
        `SELECT ('x' || lpad(substr(value->>'timestamp', 3), 16, '0'))::bit(64)::bigint / 86400 AS day,
              COUNT(DISTINCT transaction_hash) AS transactions
       FROM herald_history_events
       WHERE chain = $1 AND world_address = $2 AND game_id = $3 AND value ? 'timestamp'
       GROUP BY day ORDER BY day`,
        [this.chain, this.worldAddress, gameId],
      ),
    );
    const counts = await awaitIo(
      this.pool.query<{ tiles_explored: string; battles: string }>(
        `SELECT COUNT(*) FILTER (WHERE model = 'StoryEvent' AND value->'story' ? 'ExplorationReward') AS tiles_explored,
              COUNT(*) FILTER (WHERE model = 'BattleEvent') AS battles
       FROM herald_history_events
       WHERE chain = $1 AND world_address = $2 AND game_id = $3`,
        [this.chain, this.worldAddress, gameId],
      ),
    );
    const daily = days.rows.map((row) => ({
      day: new Date(Number(row.day) * 86_400_000).toISOString().slice(0, 10),
      transactions: Number(row.transactions),
    }));
    return {
      transactions: { total: daily.reduce((sum, { transactions }) => sum + transactions, 0), days: daily },
      tiles_explored: Number(counts.rows[0]?.tiles_explored ?? 0),
      battles: Number(counts.rows[0]?.battles ?? 0),
    };
  }

  /** Pages story history forward from a consumer cursor; the progress marker never rewinds. */
  public async queryStoryCursor(after: StoryHistoryCursor | null, limit: number): Promise<HeraldStoryHistoryPage> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) throw new Error("Invalid story page size");
    const head = await this.historyProgress();
    if (head === null) throw new Error("Story history has no complete head");
    const page = {
      chain: this.chain,
      world_address: this.worldAddress,
      complete_through_block: head,
      next_cursor: endOfStoryBlock(head),
      items: [] as HeraldHistoryEvent[],
    };
    if (!after) return page;
    const cursor = parseStoryHistoryCursor(after);
    if (cursor.block > head) throw new Error("Story history head regressed behind the consumer");
    const result = await awaitIo(
      this.pool.query<HeraldHistoryEvent>(
        `SELECT block_number::float8, transaction_index, event_index, game_id::text, model, transaction_hash, value
       FROM herald_history_events
       WHERE chain = $1 AND world_address = $2 AND model = ANY($8::text[]) AND block_number <= $3
         AND (block_number, transaction_index, event_index) > ($4, $5, $6)
       ORDER BY block_number, transaction_index, event_index LIMIT $7`,
        [
          this.chain,
          this.worldAddress,
          head,
          cursor.block,
          cursor.transaction,
          cursor.event,
          limit + 1,
          this.codec.storyModels,
        ],
      ),
    );
    page.items = result.rows.slice(0, limit).map((row) => ({ ...row, value: normalizeArchivedTroopValues(row.value) }));
    if (result.rows.length > limit) {
      const last = page.items.at(-1)!;
      page.next_cursor = { block: last.block_number, transaction: last.transaction_index, event: last.event_index };
    }
    return page;
  }

  public async queryEvents(query: HistoryQuery): Promise<HeraldHistoryPage> {
    const filters = ["chain = $1", "world_address = $2", "game_id = $3"];
    const values: unknown[] = [this.chain, this.worldAddress, query.gameId];
    const addFilter = (sql: string, value: unknown) => {
      values.push(value);
      filters.push(sql.replaceAll("$value", `$${values.length}`));
    };
    if (query.model) addFilter("model = $value", query.model);
    if (query.story) addFilter("value->'story' ? $value", query.story);
    if (query.owner !== undefined) {
      const owners = [query.owner].flat().map(normalizeFelt);
      addFilter("(owner = ANY($value::text[]) OR participants && $value::text[])", owners);
    }
    if (query.entityId)
      addFilter(
        "(entity_id = $value::numeric OR entities @> ARRAY[$value]::text[])",
        BigInt(query.entityId).toString(),
      );

    if (query.before) {
      values.push(query.before.block, query.before.transaction, query.before.event);
      filters.push(
        `(block_number, transaction_index, event_index) < ($${values.length - 2}, $${values.length - 1}, $${values.length})`,
      );
    }

    // The marker first, then the rows: a writer appends a block's stories and its progress in one transaction, so every
    // story through the marker read here is already committed when the rows are read. Read after, it could certify
    // stories committed between the two reads that the rows never saw.
    const completeThroughBlock = await this.historyProgress();
    values.push(query.limit + 1);
    const rows = await awaitIo(
      this.pool.query<{
        block_number: string;
        event_index: number;
        game_id: string;
        model: string;
        transaction_hash: string;
        transaction_index: number;
        value: DecodedRecord;
      }>(
        `SELECT block_number, event_index, game_id::text, model, transaction_hash, transaction_index, value
       FROM herald_history_events
       WHERE ${filters.join(" AND ")}
       ORDER BY block_number DESC, transaction_index DESC, event_index DESC
       LIMIT $${values.length}`,
        values,
      ),
    );

    const items = rows.rows.slice(0, query.limit).map((row) => ({
      ...row,
      block_number: Number(row.block_number),
      game_id: row.game_id,
      value: normalizeArchivedTroopValues(row.value),
    }));
    const last = items.at(-1);
    return {
      complete_through_block: completeThroughBlock,
      items,
      limit: query.limit,
      next_cursor:
        rows.rows.length > query.limit && last
          ? encodeStoryHistoryCursor({
              block: last.block_number,
              transaction: last.transaction_index,
              event: last.event_index,
            })
          : null,
    };
  }

  public async close(): Promise<void> {
    await this.pool.end();
  }
}
