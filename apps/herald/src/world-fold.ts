import { expeditionDayEndsAt, readExpeditionRules, type ExpeditionRules } from "@bibliothecadao/eternum/expeditions";
import { hasSingleTilePosition } from "@bibliothecadao/eternum/game-client";
import {
  deriveGameSyncScope,
  scopeInputKeys,
  SCOPE_INPUT_MODELS,
  sharedScopeLookups,
  gameSyncRowKeys,
  gameSyncScopeKeys,
  isClientGameSyncModel,
  isScopedGameSyncModel,
  rowInGameSyncScope,
  type GameSyncScope,
} from "@bibliothecadao/eternum/game-sync-models";
import { toJsonValue, type ModelRegistry } from "./model-registry";
import { directoryFact, FINALIZED_GAME_MODELS } from "./native/read-models";
import { normalizeArchivedTroopValues } from "./native/release-definition";
import { nativeRowKey } from "./native/row-key";
import type { NativeModelName } from "../../../contracts/l3/world-native/schema/client.gen";
import { rowStreamKeys } from "./subscription-keys";
import type {
  DecodedRecord,
  DecodedWorldEvent,
  FoldChange,
  FoldCheckpoint,
  FoldCheckpointRow,
  FoldRow,
  FoldSet,
  GameSnapshot,
} from "./types";

interface StoredModelRow {
  key: DecodedRecord;
  value: DecodedRecord;
}

const persistentModelNames = (registry: ModelRegistry): readonly string[] => [
  ...registry.persistent.map(({ definition }) => definition.name),
];

const asJsonRecord = (value: DecodedRecord): DecodedRecord => {
  const jsonValue = toJsonValue(value);
  if (typeof jsonValue !== "object" || jsonValue === null || Array.isArray(jsonValue)) {
    throw new Error("Decoded model did not serialize to a JSON object");
  }
  return jsonValue as DecodedRecord;
};

export const CHECKPOINT_SLICE_ROWS = 5_000;

const compareRowKeys = (left: string, right: string): number => (left < right ? -1 : left > right ? 1 : 0);

const belongsToGame = (row: StoredModelRow, gameId: bigint): boolean => {
  const value = row.key.game_id;
  if (typeof value !== "bigint" && typeof value !== "number" && typeof value !== "string") {
    throw new Error("Game-scoped model row has no scalar game_id key");
  }
  return BigInt(value) === gameId;
};

const scalarGameId = (key: DecodedRecord, model: string): string => {
  const value = key.game_id;
  if (typeof value !== "bigint" && typeof value !== "number" && typeof value !== "string") {
    throw new Error(`Game-scoped model ${model} has no scalar game_id key`);
  }
  return BigInt(value).toString();
};

const checkpointRow = ([entityId, row]: [string, StoredModelRow]): FoldCheckpointRow => ({
  entity_id: entityId,
  key: asJsonRecord(row.key),
  value: asJsonRecord(row.value),
});

export function finalizedGames(rows: (model: string) => readonly DecodedRecord[]): string[] {
  return rows("GameRegistry")
    .filter((value) => value.settled === true)
    .map((value) => BigInt(value.game_id as string).toString());
}

/**
 * A checkpoint is only restorable when it was folded from exactly the registry's persistent model set: a model added
 * to the sync manifest has rows in history the checkpoint never saw, so the fold must be rebuilt from genesis.
 * Returns the human-readable difference, or undefined when the sets match.
 */
export const checkpointModelMismatch = (registry: ModelRegistry, checkpoint: FoldCheckpoint): string | undefined => {
  if (checkpoint.version !== 2) return "row identity version differs";
  if (registry.nativeSchemaIdentity !== checkpoint.native_schema_identity) return "native schema identity differs";
  const expectedModels = new Set(persistentModelNames(registry));
  const restoredModels = new Set(checkpoint.models.map(({ model }) => model));
  const missing = [...expectedModels].filter((model) => !restoredModels.has(model));
  const unexpected = [...restoredModels].filter((model) => !expectedModels.has(model));
  if (missing.length === 0 && unexpected.length === 0) return undefined;
  return `missing=${missing.join(",") || "none"}, unexpected=${unexpected.join(",") || "none"}`;
};

// The client streams the snapshot into its store one model page at a time and renders from the first pages that
// carry the world's structures and explored tiles; those go first, the rest keep registry order.
const SNAPSHOT_STREAMING_PRIORITY: readonly string[] = ["TileOpt", "TileOccupancy", "Structure"];

const orderSnapshotModelsForStreaming = <TDefinition extends { name: string }>(
  definitions: readonly TDefinition[],
): TDefinition[] => {
  const rank = (name: string) => {
    const index = SNAPSHOT_STREAMING_PRIORITY.indexOf(name);
    return index === -1 ? SNAPSHOT_STREAMING_PRIORITY.length : index;
  };
  return [...definitions].sort((left, right) => rank(left.name) - rank(right.name));
};

/** The index owner of deployment-wide rows, beside one per game. */
const DEPLOYMENT_ROWS = "deployment";
const SHARED_SCOPE_LOOKUPS: ReadonlySet<string> = new Set(sharedScopeLookups);
const scopeInputs = new Set<string>(SCOPE_INPUT_MODELS);
const isScopeIndexModel = (model: string) => isScopedGameSyncModel(model, true) || scopeInputs.has(model);

/** The keys a row is indexed by: the lookups subscriptionScope makes, and the keys a scope holds rows by. */
const indexKeys = (model: string, row: StoredModelRow, spacing: number): string[] => {
  const facts = { ...row.key, ...row.value };
  const held = gameSyncRowKeys(model, facts, spacing);
  return [...scopeInputKeys(model, facts, spacing), ...(held === "shared" ? [] : held.filter((key) => key !== "*"))];
};

/** A request for rows a finalized game no longer keeps; its review snapshot holds them. */
export class GameFinalizedError extends Error {
  constructor(
    readonly gameId: string,
    models: readonly string[],
  ) {
    super(`Game ${gameId} is finalized; its review snapshot holds ${models.join(", ")}`);
  }
}

interface ScopeIndex {
  spacing: number;
  /** Entity ids per `model|key`. */
  entityIds: Map<string, Set<string>>;
}

export class WorldFold {
  private readonly registry: ModelRegistry;

  private readonly parent?: WorldFold;

  private readonly rowsByModel = new Map<string, Map<string, StoredModelRow | null>>();

  private readonly entityIdsByGameByModel = new Map<string, Map<string, Set<string>>>();

  /**
   * Built for a game on its first expedition scope and kept current as rows change, so a scope and a scoped snapshot
   * cost the scope's own rows. An overlay's index holds only the rows the overlay itself changed.
   */
  private readonly scopeIndexes = new Map<string, ScopeIndex>();

  private scopeRowChanges = 0;

  private sharedScopeReads = { revision: -1, rows: new Map<string, FoldRow[]>() };

  /** Finalized games whose other rows are evicted: later writes to those rows are dropped the same way. */
  private readonly evictedGames = new Set<string>();
  private invariantViolationCount = 0;
  // References canonical occupancy rows; overlay tombstones hide the parent's old position.
  private readonly structureTiles = new Map<string, string | null>();
  private directoryChanges = 0;

  public directoryRevision(): number {
    return (this.parent?.directoryRevision() ?? 0) + this.directoryChanges;
  }

  public keyedRow(
    model: NativeModelName,
    keys: readonly (string | number | bigint)[],
  ): Record<string, unknown> | undefined {
    if (!this.rowsByModel.has(model)) throw new Error(`Fold has no row collection for ${model}`);
    return this.currentRow(model, nativeRowKey(keys))?.value;
  }

  public structurePosition(gameId: string, entityId: string): Record<string, unknown> | undefined {
    const key = `${BigInt(gameId)}:${BigInt(entityId)}`;
    const tile = this.structureTile(key);
    return tile ? this.currentRow("TileOccupancy", tile)?.value : undefined;
  }

  private structureTile(key: string): string | null | undefined {
    return this.structureTiles.has(key) ? this.structureTiles.get(key) : this.parent?.structureTile(key);
  }

  private updateDirectoryIndex(model: string, entityId: string, before?: StoredModelRow, after?: StoredModelRow): void {
    const visible = (row: StoredModelRow | undefined) =>
      toJsonValue(directoryFact(model, row && { ...row.key, ...row.value }));
    if (model !== "TileOccupancy") {
      if (JSON.stringify(visible(before)) !== JSON.stringify(visible(after))) this.directoryChanges++;
      return;
    }
    const structure = (row: StoredModelRow | undefined) => {
      if (
        !row ||
        row.value.is_structure !== true ||
        !hasSingleTilePosition({
          entity_id: BigInt(row.value.entity_id as bigint),
          category: Number(row.value.category),
        })
      )
        return undefined;
      return `${BigInt(row.key.game_id as bigint)}:${BigInt(row.value.entity_id as bigint)}`;
    };
    const previous = structure(before);
    const next = structure(after);
    if (previous === next) return;
    const removed = previous && this.structureTile(previous) === entityId;
    const placed = next && this.structureTile(next) !== entityId;
    if (removed) {
      if (this.parent) this.structureTiles.set(previous, null);
      else this.structureTiles.delete(previous);
    }
    if (next) this.structureTiles.set(next, entityId);
    if (removed || placed) this.directoryChanges++;
  }

  constructor(registry: ModelRegistry, parent?: WorldFold) {
    this.registry = registry;
    this.parent = parent;
    registry.persistent.forEach(({ definition }) => {
      this.rowsByModel.set(definition.name, new Map());
      if (definition.scope === "game") this.entityIdsByGameByModel.set(definition.name, new Map());
    });
  }

  public static restore(registry: ModelRegistry, checkpoint: FoldCheckpoint): WorldFold {
    if (BigInt(checkpoint.world_address) !== BigInt(registry.worldAddress)) {
      throw new Error(`Checkpoint world ${checkpoint.world_address} does not match ${registry.worldAddress}`);
    }

    const fold = new this(registry);
    const mismatch = checkpointModelMismatch(registry, checkpoint);
    if (mismatch) throw new Error(`Checkpoint model mismatch; ${mismatch}`);

    for (const model of checkpoint.models) {
      const rows = fold.rowsByModel.get(model.model)!;
      for (const row of model.rows) {
        const stored = { key: row.key, value: normalizeArchivedTroopValues(row.value) };
        rows.set(row.entity_id, stored);
        fold.addEntityToGameIndex(model.model, row.entity_id, stored);
        fold.updateDirectoryIndex(model.model, row.entity_id, undefined, stored);
      }
    }
    return fold;
  }

  public apply(event: DecodedWorldEvent): FoldChange | undefined {
    if (event.kind === "event") {
      return {
        event: true,
        gameId: this.eventGameId(event),
        set: {
          key: event.entityId,
          model: event.model.name,
          value: asJsonRecord({ ...event.key, ...event.value }),
        },
      };
    }

    const rows = this.rowsByModel.get(event.model.name);
    if (!rows) throw new Error(`Store event ${event.model.name} is not a persistent sync model`);

    const gameId = this.eventGameId(event);
    if (gameId !== undefined && this.isEvicted(gameId, event.model.name)) return undefined;
    const existing = this.storedRow(event.model.name, event.entityId);
    if (event.kind === "delete" && !existing) return undefined;

    const previous = this.currentRow(event.model.name, event.entityId);
    const own = rows.get(event.entityId) ?? undefined;
    if (event.kind === "set") {
      rows.set(event.entityId, { key: event.key, value: event.value });
    } else if (event.kind === "delete") {
      if (this.parent) rows.set(event.entityId, null);
      else rows.delete(event.entityId);
    } else if (!existing) {
      return this.reportInvariantViolation(event, "write to a row the fold does not hold");
    } else if (event.kind === "update") {
      rows.set(event.entityId, { key: existing.key, value: event.value });
    } else {
      rows.set(event.entityId, {
        key: existing.key,
        value: { ...existing.value, [event.member]: event.value },
      });
    }

    this.updateGameIndex(event.model.name, event.entityId, existing, rows.get(event.entityId) ?? undefined);
    this.updateDirectoryIndex(event.model.name, event.entityId, existing, rows.get(event.entityId) ?? undefined);
    this.updateScopeIndex(event.model.name, event.entityId, own, rows.get(event.entityId));

    if (event.kind === "delete") return { del: { key: event.entityId, model: event.model.name }, gameId, previous };
    return { gameId, set: this.currentRow(event.model.name, event.entityId)!, previous };
  }

  public currentRow(model: string, entityId: string): FoldSet | undefined {
    const row = this.storedRow(model, entityId);
    return row ? { key: entityId, model, value: asJsonRecord({ ...row.key, ...row.value }) } : undefined;
  }

  public get worldAddress(): ModelRegistry["worldAddress"] {
    return this.registry.worldAddress;
  }

  public async checkpointJson(pause: () => Promise<void>): Promise<string> {
    const models: string[] = [];
    for (const { model, entries } of this.checkpointEntries()) {
      const slices: string[] = [];
      for (let start = 0; start < entries.length; start += CHECKPOINT_SLICE_ROWS) {
        await pause();
        slices.push(
          JSON.stringify(entries.slice(start, start + CHECKPOINT_SLICE_ROWS).map(checkpointRow)).slice(1, -1),
        );
      }
      models.push(`{"model":${JSON.stringify(model)},"rows":[${slices.join(",")}]}`);
    }
    return `${JSON.stringify(this.checkpointHeader()).slice(0, -1)},"models":[${models.join(",")}]}`;
  }

  private checkpointHeader(): Omit<FoldCheckpoint, "models"> {
    return {
      version: 2,
      native_schema_identity: this.registry.nativeSchemaIdentity,
      world_address: this.registry.worldAddress,
    };
  }

  private checkpointEntries(): { model: string; entries: [string, StoredModelRow][] }[] {
    return persistentModelNames(this.registry).map((model) => ({
      model,
      entries: [...this.materializedRows(model).entries()],
    }));
  }

  public overlay(): WorldFold {
    return new WorldFold(this.registry, this);
  }

  /** Every client fact, including those marked for eviction: a review is frozen before eviction. */
  public async reviewSnapshot(
    gameId: string | number | bigint,
    confirmedBlock: number,
    pause: () => Promise<void> = async () => undefined,
  ): Promise<GameSnapshot> {
    const id = BigInt(gameId);
    const held = this.snapshotDefinitions().map((definition) => ({
      model: definition.name,
      entries: this.snapshotModelRows(definition, id),
    }));
    const models: GameSnapshot["models"] = [];
    for (const { model, entries } of held) {
      const rows: FoldRow[] = [];
      for (let start = 0; start < entries.length; start += CHECKPOINT_SLICE_ROWS) {
        await pause();
        for (const [key, row] of entries.slice(start, start + CHECKPOINT_SLICE_ROWS))
          rows.push({ key, value: asJsonRecord({ ...row.key, ...row.value }) });
      }
      await pause();
      models.push({ model, rows: rows.sort((left, right) => compareRowKeys(left.key, right.key)) });
    }
    return { game_id: id.toString(), confirmed_block: confirmedBlock, models };
  }

  /** Chain events this confirmed fold skipped because they broke a contract invariant (see reportInvariantViolation). */
  public get invariantViolations(): number {
    return this.invariantViolationCount;
  }

  public retainedRowCount(): number {
    return persistentModelNames(this.registry).reduce((total, model) => total + this.materializedRows(model).size, 0);
  }

  public gameRowCount(model: string, gameId: string, aspectMembers = false): number {
    const games = this.entityIdsByGameByModel.get(model);
    const rows = games ? (games.get(BigInt(gameId).toString())?.size ?? 0) : (this.rowsByModel.get(model)?.size ?? 0);
    if (!aspectMembers || !this.isKeyedByEntity(model)) return rows;
    return Math.min(rows, this.gameRowCount("HomeAspect", gameId));
  }

  public modelRows(model: string): FoldRow[] {
    return [...this.materializedRows(model).entries()]
      .map(([key, row]) => ({ key, value: asJsonRecord({ ...row.key, ...row.value }) }))
      .sort((left, right) => compareRowKeys(left.key, right.key));
  }

  public snapshot(
    gameId: string | number | bigint,
    confirmedBlock: number,
    models?: readonly string[],
    scope?: GameSyncScope,
  ): GameSnapshot {
    this.refuseEvictedModels(BigInt(gameId).toString(), models);
    return this.snapshotRows(gameId, confirmedBlock, models, scope);
  }

  public gameRows(model: string, gameId: string): FoldRow[] {
    return [...this.materializedGameRows(model, BigInt(gameId)).entries()].map(([key, row]) => ({
      key,
      value: asJsonRecord({ ...row.key, ...row.value }),
    }));
  }

  public subscriptionScope(
    gameId: string,
    actor: string | undefined,
    timestamp: number,
    visit?: string,
  ): GameSyncScope {
    return deriveGameSyncScope(
      actor,
      timestamp,
      this.expeditionRules(gameId),
      (model, spacing, keys) => this.scopeRows(model, gameId, spacing, keys),
      visit,
    );
  }

  /**
   * The game's season calendar and grid, read once for scopes, their expiry and routing: null for a game without
   * expeditions or not yet created. A game with expedition rules but no game or settlement rules is refused.
   */
  private expeditionRules(gameId: string): ExpeditionRules | null {
    return readExpeditionRules((model) => this.gameRows(model, gameId)[0]?.value, Number(gameId));
  }

  /** The first timestamp at which the scope must be taken again: the game's start, or the expedition's rollover. */
  public scopeValidUntil(gameId: string, timestamp: number): number {
    const expedition = this.expeditionRules(gameId);
    if (!expedition) return Number.POSITIVE_INFINITY;
    const { startMainAt } = expedition;
    const rollover = expeditionDayEndsAt(expedition, timestamp);
    return timestamp < startMainAt ? Math.min(startMainAt, rollover) : rollover;
  }

  public subscriptionSnapshot(
    gameId: string,
    block: number,
    scope: GameSyncScope,
    models?: readonly string[],
  ): GameSnapshot {
    return this.snapshot(gameId, block, models, scope);
  }

  /**
   * Narrows every model with an `owner` to one account's rows: those it owns, and those owned by one of its structures
   * (an army's owner is its home structure). An account is a felt far above any structure id, so one rule covers both.
   * Models without an owner pass whole.
   */
  public ownedBy(gameId: string, snapshot: GameSnapshot, account: string): GameSnapshot {
    const owner = BigInt(account);
    if (owner <= 0n || owner >= (1n << 251n) - 256n) throw new Error("Invalid owner account");
    const structures = new Set(
      [...this.materializedGameRows("Structure", BigInt(gameId)).values()]
        .filter(({ value }) => BigInt(value.owner as bigint) === owner)
        .map(({ key }) => BigInt(key.entity_id as bigint)),
    );
    const owns = (value: DecodedRecord) =>
      value.owner === undefined ||
      BigInt(value.owner as string) === owner ||
      structures.has(BigInt(value.owner as string));
    return {
      ...snapshot,
      models: snapshot.models.map(({ model, rows }) => ({ model, rows: rows.filter(({ value }) => owns(value)) })),
    };
  }

  public aspectMembersOnly(gameId: string, snapshot: GameSnapshot): GameSnapshot {
    const homes = new Set(
      [...this.materializedGameRows("HomeAspect", BigInt(gameId)).values()].map(({ key }) =>
        BigInt(key.home as bigint),
      ),
    );
    const isMember = (value: Record<string, unknown>) => homes.has(BigInt(value.entity_id as string));
    return {
      ...snapshot,
      models: snapshot.models.map(({ model, rows }) => ({
        model,
        rows: this.isKeyedByEntity(model) ? rows.filter(({ value }) => isMember(value)) : rows,
      })),
    };
  }

  private isKeyedByEntity(model: string): boolean {
    return this.registry.persistent.some(
      ({ definition, manifest }) =>
        definition.name === model && manifest.members.some(({ key, name }) => key && name === "entity_id"),
    );
  }

  /** How this game's changed rows reach subscriptions: rowStreamKeys on the expedition grid, if the game has one. */
  public streamKeys(gameId: string): (row: FoldSet) => readonly string[] | "everyone" {
    const spacing = this.expeditionRules(gameId)?.spacing;
    return (row) => rowStreamKeys(row.model, row.value, spacing);
  }

  public finalizedGameIds(): readonly string[] {
    return finalizedGames((model) => this.modelRows(model).map(({ value }) => value));
  }

  /** Drops each finalized game's rows beyond its directory and standings; call once its review snapshot is frozen. */
  public evictFinalizedGames(gameIds: readonly string[]): void {
    if (this.parent) throw new Error("Only the confirmed fold evicts finalized games");
    const finalized = new Set(this.finalizedGameIds());
    for (const gameId of gameIds) {
      if (!finalized.has(gameId) || this.evictedGames.has(gameId)) continue;
      this.evictedGames.add(gameId);
      this.scopeIndexes.delete(gameId);
      this.scopeRowChanges++;
      for (const [model, games] of this.entityIdsByGameByModel) {
        if (FINALIZED_GAME_MODELS.has(model)) continue;
        const rows = this.rowsByModel.get(model)!;
        for (const entityId of games.get(gameId) ?? []) rows.delete(entityId);
        games.delete(gameId);
      }
    }
  }

  public gameplayAccounts(gameId: string | number | bigint): ReadonlySet<string> {
    return new Set(
      this.modelRows("PlayerEntry")
        .filter(({ value }) => BigInt(value.game_id as string) === BigInt(gameId))
        .map(({ value }) => `0x${BigInt(value.player as string).toString(16)}`),
    );
  }

  private snapshotRows(
    gameIdInput: string | number | bigint,
    confirmedBlock: number,
    requestedModels?: readonly string[],
    scope?: GameSyncScope,
  ): GameSnapshot {
    const gameId = BigInt(gameIdInput);
    const definitions = this.snapshotDefinitions(requestedModels);
    const scopeKeys = scope?.expedition ? gameSyncScopeKeys(scope) : undefined;
    const models = definitions.map((definition) => {
      const gameRows = this.snapshotModelRows(definition, gameId, scope, scopeKeys)
        .map(([key, row]): FoldRow => ({ key, value: asJsonRecord({ ...row.key, ...row.value }) }))
        .sort((left, right) => compareRowKeys(left.key, right.key));
      return { model: definition.name, rows: gameRows };
    });

    return {
      game_id: gameId.toString(),
      confirmed_block: confirmedBlock,
      models,
    };
  }

  private snapshotDefinitions(requestedModels?: readonly string[]) {
    const definitions = this.registry.persistent
      .map(({ definition }) => definition)
      .filter(({ name }) => isClientGameSyncModel(name));
    if (!requestedModels || requestedModels.length === 0) {
      return orderSnapshotModelsForStreaming(definitions);
    }

    const requested = new Set(requestedModels);
    const available = new Set(definitions.map(({ name }) => name));
    const missing = [...requested].filter((model) => !available.has(model));
    if (missing.length > 0) throw new Error(`Unknown snapshot models: ${missing.join(", ")}`);
    return orderSnapshotModelsForStreaming(definitions.filter(({ name }) => requested.has(name)));
  }

  /**
   * A model's rows in a snapshot: every row; with a scope, the rows it holds. An expedition scope finds its rows through
   * the index, so a scoped snapshot costs the scope's rows, not the game's.
   */
  private snapshotModelRows(
    definition: { name: string; scope: "game" | "deployment" },
    gameId: bigint,
    scope?: GameSyncScope,
    scopeKeys?: ReadonlySet<string>,
  ): [string, StoredModelRow][] {
    const { name } = definition;
    const owner = definition.scope === "deployment" ? DEPLOYMENT_ROWS : gameId.toString();
    if (scope?.expedition && scopeKeys && isScopedGameSyncModel(name, true))
      return [...this.scopeEntityIds(name, owner, scope.expedition.spacing, scopeKeys)].map((entityId) => [
        entityId,
        this.storedRow(name, entityId)!,
      ]);
    const rows = [
      ...(owner === DEPLOYMENT_ROWS ? this.materializedRows(name) : this.materializedGameRows(name, gameId)).entries(),
    ];
    return scope ? rows.filter(([, row]) => rowInGameSyncScope(name, { ...row.key, ...row.value }, scope)) : rows;
  }

  /**
   * The rows of these scope models with any of these index keys: what a scope's added or removed keys reach, found
   * through the scope index, so a scope change costs the rows it changes. Only scope models are indexed.
   */
  public scopeKeyRows(
    gameId: string,
    spacing: number,
    keys: ReadonlySet<string>,
    models: readonly string[],
  ): FoldSet[] {
    this.refuseEvictedModels(BigInt(gameId).toString(), models);
    if (keys.size === 0) return [];
    return this.snapshotDefinitions(models).flatMap((definition) => {
      if (!isScopedGameSyncModel(definition.name, true)) throw new Error(`${definition.name} is not a scope model`);
      const owner = definition.scope === "deployment" ? DEPLOYMENT_ROWS : BigInt(gameId).toString();
      return [...this.scopeEntityIds(definition.name, owner, spacing, keys)].map((key) => {
        const row = this.storedRow(definition.name, key)!;
        return { key, model: definition.name, value: asJsonRecord({ ...row.key, ...row.value }) };
      });
    });
  }

  /** The game's rows of a scope model matching any of these index keys. */
  private scopeRows(model: string, gameId: string, spacing: number, keys: readonly string[]): FoldRow[] {
    return keys.every((key) => SHARED_SCOPE_LOOKUPS.has(key))
      ? this.sharedScopeRows(model, gameId, spacing, keys)
      : this.readScopeRows(model, gameId, spacing, keys);
  }

  private sharedScopeRows(model: string, gameId: string, spacing: number, keys: readonly string[]): FoldRow[] {
    const revision = this.scopeRevision();
    if (this.sharedScopeReads.revision !== revision) this.sharedScopeReads = { revision, rows: new Map() };
    const read = `${model}|${gameId}|${spacing}|${keys.join(",")}`;
    let rows = this.sharedScopeReads.rows.get(read);
    if (!rows) {
      rows = this.readScopeRows(model, gameId, spacing, keys);
      this.sharedScopeReads.rows.set(read, rows);
    }
    return rows;
  }

  private scopeRevision(): number {
    return (this.parent?.scopeRevision() ?? 0) + this.scopeRowChanges;
  }

  private readScopeRows(model: string, gameId: string, spacing: number, keys: readonly string[]): FoldRow[] {
    return [...this.scopeEntityIds(model, gameId, spacing, new Set(keys))].map((key) => {
      const row = this.storedRow(model, key)!;
      return { key, value: { ...row.key, ...row.value } };
    });
  }

  /** Entity ids of a model's rows, in a game or deployment-wide, with any of these index keys. */
  private scopeEntityIds(model: string, owner: string, spacing: number, keys: ReadonlySet<string>): Set<string> {
    const index = this.scopeIndex(owner, spacing);
    const entityIds = new Set<string>();
    // An overlay indexes only the rows it changed; for every other entity its parent's answer stands.
    if (this.parent) {
      const changed = this.rowsByModel.get(model)!;
      for (const entityId of this.parent.scopeEntityIds(model, owner, spacing, keys))
        if (!changed.has(entityId)) entityIds.add(entityId);
    }
    for (const key of keys) for (const entityId of index.get(`${model}|${key}`) ?? []) entityIds.add(entityId);
    return entityIds;
  }

  private scopeIndex(owner: string, spacing: number): Map<string, Set<string>> {
    const existing = this.scopeIndexes.get(owner);
    // Deployment-wide rows carry no region, so their keys do not depend on a game's spacing.
    if (existing && (owner === DEPLOYMENT_ROWS || existing.spacing === spacing)) return existing.entityIds;
    const index: ScopeIndex = { spacing, entityIds: new Map() };
    this.scopeIndexes.set(owner, index);
    for (const { definition } of this.registry.persistent) {
      if (!isScopeIndexModel(definition.name)) continue;
      if ((definition.scope === "deployment") !== (owner === DEPLOYMENT_ROWS)) continue;
      for (const [entityId, row] of this.ownRows(definition.name, owner))
        this.addToScopeIndex(definition.name, entityId, row);
    }
    return index.entityIds;
  }

  /** The rows of a model this fold holds itself for an index owner: an overlay holds only the rows it changed. */
  private *ownRows(model: string, owner: string): Iterable<[string, StoredModelRow]> {
    const rows = this.rowsByModel.get(model)!;
    const entityIds =
      owner === DEPLOYMENT_ROWS ? rows.keys() : (this.entityIdsByGameByModel.get(model)?.get(owner) ?? []);
    for (const entityId of entityIds) {
      const row = rows.get(entityId);
      if (row && this.scopeIndexOwner(model, row) === owner) yield [entityId, row];
    }
  }

  private updateScopeIndex(
    model: string,
    entityId: string,
    previous: StoredModelRow | undefined,
    current: StoredModelRow | null | undefined,
  ): void {
    if (!isScopeIndexModel(model)) return;
    this.scopeRowChanges++;
    if (this.scopeIndexes.size === 0) return;
    if (previous) this.removeFromScopeIndex(model, entityId, previous);
    if (current) this.addToScopeIndex(model, entityId, current);
  }

  private scopeIndexOwner(model: string, row: StoredModelRow): string {
    return this.entityIdsByGameByModel.has(model) ? scalarGameId(row.key, model) : DEPLOYMENT_ROWS;
  }

  private addToScopeIndex(model: string, entityId: string, row: StoredModelRow): void {
    const index = this.scopeIndexes.get(this.scopeIndexOwner(model, row));
    if (!index) return;
    for (const key of indexKeys(model, row, index.spacing)) {
      const entityIds = index.entityIds.get(`${model}|${key}`) ?? new Set<string>();
      entityIds.add(entityId);
      index.entityIds.set(`${model}|${key}`, entityIds);
    }
  }

  private removeFromScopeIndex(model: string, entityId: string, row: StoredModelRow): void {
    const index = this.scopeIndexes.get(this.scopeIndexOwner(model, row));
    if (!index) return;
    for (const key of indexKeys(model, row, index.spacing)) {
      const entityIds = index.entityIds.get(`${model}|${key}`);
      entityIds?.delete(entityId);
      if (entityIds?.size === 0) index.entityIds.delete(`${model}|${key}`);
    }
  }

  private eventGameId(event: DecodedWorldEvent): string | undefined {
    if (event.kind === "event" && event.value.game_id !== undefined) return scalarGameId(event.value, event.model.name);
    if (event.model.scope === "deployment") return undefined;
    return scalarGameId(event.key, event.model.name);
  }

  private refuseEvictedModels(gameId: string, models?: readonly string[]): void {
    const evicted = this.snapshotDefinitions(models).filter(
      ({ name, scope }) => scope === "game" && this.isEvicted(gameId, name),
    );
    if (evicted.length > 0)
      throw new GameFinalizedError(
        gameId,
        evicted.map(({ name }) => name),
      );
  }

  private isEvicted(gameId: string, model: string): boolean {
    const evicted = this.parent ? this.parent.isEvicted(gameId, model) : this.evictedGames.has(gameId);
    return evicted && !FINALIZED_GAME_MODELS.has(model);
  }

  private storedRow(model: string, entityId: string): StoredModelRow | undefined {
    const rows = this.rowsByModel.get(model);
    if (!rows) return undefined;
    if (rows.has(entityId)) return rows.get(entityId) ?? undefined;
    return this.parent?.storedRow(model, entityId);
  }

  private materializedRows(model: string): Map<string, StoredModelRow> {
    const materialized = this.parent ? this.parent.materializedRows(model) : new Map<string, StoredModelRow>();
    const rows = this.rowsByModel.get(model);
    if (!rows) throw new Error(`Fold has no row collection for ${model}`);
    for (const [entityId, row] of rows) {
      if (row) materialized.set(entityId, row);
      else materialized.delete(entityId);
    }
    return materialized;
  }

  private materializedGameRows(model: string, gameId: bigint): Map<string, StoredModelRow> {
    const materialized = this.parent
      ? this.parent.materializedGameRows(model, gameId)
      : new Map<string, StoredModelRow>();
    const rows = this.rowsByModel.get(model);
    const entityIds = this.entityIdsByGameByModel.get(model)?.get(gameId.toString());
    if (!rows) throw new Error(`Fold has no row collection for ${model}`);
    if (!entityIds) return materialized;

    for (const entityId of entityIds) {
      const row = rows.get(entityId);
      if (row && belongsToGame(row, gameId)) materialized.set(entityId, row);
      else materialized.delete(entityId);
    }
    return materialized;
  }

  private updateGameIndex(
    model: string,
    entityId: string,
    previous: StoredModelRow | undefined,
    current: StoredModelRow | undefined,
  ): void {
    if (!this.entityIdsByGameByModel.has(model)) return;
    if (this.parent) {
      if (previous) this.addEntityToGameIndex(model, entityId, previous);
      if (current) this.addEntityToGameIndex(model, entityId, current);
      return;
    }

    if (previous) this.removeEntityFromGameIndex(model, entityId, previous);
    if (current) this.addEntityToGameIndex(model, entityId, current);
  }

  private addEntityToGameIndex(model: string, entityId: string, row: StoredModelRow): void {
    const games = this.entityIdsByGameByModel.get(model);
    if (!games) return;
    const gameId = scalarGameId(row.key, model);
    const entityIds = games.get(gameId) ?? new Set<string>();
    entityIds.add(entityId);
    games.set(gameId, entityIds);
  }

  private removeEntityFromGameIndex(model: string, entityId: string, row: StoredModelRow): void {
    const games = this.entityIdsByGameByModel.get(model);
    if (!games) return;
    const gameId = scalarGameId(row.key, model);
    const entityIds = games.get(gameId);
    if (!entityIds) return;
    entityIds.delete(entityId);
    if (entityIds.size === 0) games.delete(gameId);
  }

  /**
   * An event the contracts cannot emit, skipped whole so no held row changes. One bad event never stops a shard: the
   * confirmed fold reports and counts it, and a pre-confirmed overlay stays quiet because the confirmed fold reports the
   * same event when its block lands.
   */
  private reportInvariantViolation(event: DecodedWorldEvent, reason: string): undefined {
    if (this.parent) return undefined;
    this.invariantViolationCount += 1;
    console.error(
      JSON.stringify({
        block: event.position.blockNumber,
        entityId: event.entityId,
        event: "herald_invariant_violation",
        eventIndex: event.position.eventIndex,
        key: toJsonValue(event.key),
        kind: event.kind,
        model: event.model.name,
        reason,
        transactionHash: event.position.transactionHash,
      }),
    );
    return undefined;
  }
}
