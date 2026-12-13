import {
  decodeNativeRow,
  compileDecoder,
  integer,
  nativeRowDefinitions as definitions,
  type DeclaredAbsence,
  type WireType,
} from "./native-row";
import { hasSingleTilePosition } from "./native-occupancy";
import {
  type NativeKeys,
  type NativeModelName,
  type NativeRows,
} from "../../../../contracts/l3/world-native/schema/client.gen";
import type {
  GameSyncEvent,
  GameSyncFact,
  GameSyncRetainedKeys,
  GameSyncSnapshotState,
  GameSyncStore,
} from "../sync/game-sync-types";
import { readExpeditionRules, seasonDay } from "../utils/expeditions";
import { notifyEach } from "../utils/notify-each";
import {
  deriveGameSyncScope,
  scopeInputKeys,
  rowInGameSyncScope,
  isExpeditionScopedModel,
  isSharedGameSyncModel,
  type GameSyncScope,
} from "../sync/model-manifest";

import type { Known } from "./known-fact";

// Key readers accept safe numeric ids; decoding still validates width and preserves bigint rows.
export type ReadKeys<M extends NativeModelName> = {
  [Field in keyof NativeKeys[M]]: NativeKeys[M][Field] extends bigint ? number | bigint : NativeKeys[M][Field];
};

export type NativeFactResult<Row> = Known<Row>;

type UnusedArmySlot = { unused: true; known?: never; unknown?: never };
type AbsenceResult<M extends NativeModelName> =
  | NativeFactResult<NativeRows[M]>
  | (M extends "ArmySlot" ? UnusedArmySlot : never);

type Fact = NativeRows[NativeModelName];
type StoredFact = { readonly row: Fact; readonly wireId: string };
export type NativeFactChange = {
  [M in NativeModelName]: {
    readonly model: M;
    readonly key: string;
    readonly previous?: NativeRows[M];
    readonly current?: NativeRows[M];
  };
}[NativeModelName];
type PendingFact = { readonly key: string; readonly current?: Fact };
type PendingChanges = Map<NativeModelName, Map<string, PendingFact>>;
type HeldRow = { readonly model: NativeModelName; readonly id: string };
/** Herald is the only writer. Subscribers see all rows from a transaction before its notification. */
export class NativeFactStore implements GameSyncStore {
  private snapshot?: GameSyncSnapshotState;
  private scopeCache?: { revision: number; result: NativeFactResult<GameSyncScope> };
  private readonly lastDayRows = new Map<string, HeldRow>();
  private readonly groupIndexes = new Map<
    string,
    {
      model: NativeModelName;
      gameId: number;
      groupsOf: (row: Fact) => readonly string[];
      index: Map<string, Set<string>>;
    }
  >();

  /** Empty change lists notify readers that snapshot/clock gates changed, without inventing a fact. */
  setSnapshot(state: GameSyncSnapshotState): void {
    const before = this.snapshot;
    this.snapshot = { ...state };
    if (
      before &&
      before.gameId === state.gameId &&
      before.complete === state.complete &&
      before.actor === state.actor &&
      before.visit === state.visit &&
      !this.turnsDay(before, state)
    )
      return;
    this.revision++;
    notifyEach("NativeFactStore", this.listeners, []);
  }

  private turnsDay(before: GameSyncSnapshotState, now: GameSyncSnapshotState): boolean {
    if (before.timestamp === now.timestamp) return false;
    if (before.timestamp === undefined || now.timestamp === undefined || !now.complete) return true;
    const rules = readExpeditionRules(this, now.gameId);
    return rules !== null && seasonDay(rules, before.timestamp) !== seasonDay(rules, now.timestamp);
  }
  private revision = 0;
  getRevision = (): number => this.revision;

  private readonly models = new Map<NativeModelName, Map<string, StoredFact>>();
  private readonly wireKeys = new Map<NativeModelName, Map<string, string>>();
  private readonly gameKeys = new Map<string, Set<string>>();
  private readonly ownerKeys = new Map<string, Set<string>>();
  private readonly armyHomeKeys = new Map<string, Set<string>>();
  private readonly spatialKeys = new Map<string, Set<string>>();
  private readonly eventListeners = new Set<(event: GameSyncEvent) => void>();
  private readonly listeners = new Set<(changes: readonly NativeFactChange[]) => void>();

  get<M extends NativeModelName>(model: M, keys: ReadKeys<M>): NativeRows[M] | undefined {
    return this.models.get(model)?.get(factKey(model, keys))?.row as NativeRows[M] | undefined;
  }

  /** The original wire identity to use when replacing or deleting a held row. */
  wireKeyOf<M extends NativeModelName>(model: M, keys: ReadKeys<M>): string | undefined {
    return this.models.get(model)?.get(factKey(model, keys))?.wireId;
  }

  require<M extends NativeModelName>(model: M, keys: ReadKeys<M>): NativeRows[M] {
    const row = this.get(model, keys);
    if (!row) throw new Error(`Native ${model} is not synchronized`);
    return row;
  }

  requireOrAbsent<M extends NativeModelName>(model: M, keys: ReadKeys<M>): AbsenceResult<M>;
  requireOrAbsent<M extends NativeModelName>(
    model: M,
    keys: ReadKeys<M>,
  ): NativeFactResult<NativeRows[M]> | UnusedArmySlot {
    const present = this.get(model, keys);
    if (present) return { known: present };
    const definition = definitions[model];
    const absence = definition.absence;
    if (absence?.value !== "zero" && absence?.value !== "unused") return { unknown: `UNDECLARED_ABSENCE: ${model}` };
    const unknown = this.absenceUnknown(model, keys, absence);
    if (unknown) return { unknown };
    if (absence.value === "unused") return { unused: true };
    return {
      known: decodeNativeRow(model, {
        ...Object.fromEntries(Object.entries(definition.fields).map(([field, type]) => [field, zeroValue(type)])),
        ...keys,
      }),
    };
  }

  /** Derived once per fact/gate revision, through Herald's reader and scope rule. */
  subscriptionScope(): NativeFactResult<GameSyncScope> {
    if (this.scopeCache?.revision === this.revision) return this.scopeCache.result;
    const result = this.deriveSubscriptionScope();
    this.scopeCache = { revision: this.revision, result };
    return result;
  }

  private scopeClock(): number | undefined {
    const timestamp = this.snapshot?.timestamp;
    const rules = this.lastDayRows.size > 0 && this.snapshot ? readExpeditionRules(this, this.snapshot.gameId) : null;
    return rules && timestamp !== undefined ? Math.min(timestamp, rules.endAt - 1) : timestamp;
  }

  private deriveSubscriptionScope(timestamp = this.scopeClock()): NativeFactResult<GameSyncScope> {
    const snapshot = this.snapshot;
    if (!snapshot?.complete) return { unknown: "INCOMPLETE_SNAPSHOT" };
    if (snapshot.actor === undefined) return { unknown: "INCOMPLETE_ACTOR_SNAPSHOT" };
    try {
      const rules = readExpeditionRules(this, snapshot.gameId);
      if (rules && timestamp === undefined) return { unknown: "UNKNOWN_SCOPE_CLOCK" };
      return {
        known: deriveGameSyncScope(
          snapshot.actor ?? undefined,
          timestamp ?? 0,
          rules,
          (model, spacing, keys) => this.scopeRows(model, snapshot.gameId, spacing, keys),
          snapshot.visit,
        ),
      };
    } catch (error) {
      return { unknown: `INCOMPLETE_SCOPE: ${error instanceof Error ? error.message : String(error)}` };
    }
  }

  private scopeRows(
    model: NativeModelName,
    gameId: number,
    spacing: number | undefined,
    keys: readonly string[],
  ): { value: Record<string, unknown> }[] {
    const index = this.groupIndex(`scope:${model}:${gameId}:${spacing}`, model, gameId, (row) =>
      scopeInputKeys(model, row as Record<string, unknown>, spacing),
    );
    const rows = this.models.get(model);
    const found = new Set(keys.flatMap((key) => [...(index.get(key) ?? [])]));
    return [...found].map((key) => ({ value: rows!.get(key)!.row as Record<string, unknown> }));
  }

  private groupIndex(
    name: string,
    model: NativeModelName,
    gameId: number,
    groupsOf: (row: Fact) => readonly string[],
  ): Map<string, Set<string>> {
    let index = this.groupIndexes.get(name)?.index;
    if (index) return index;
    index = new Map();
    for (const key of this.gameKeys.get(`${model}:${gameId}`) ?? [])
      for (const group of groupsOf(this.models.get(model)!.get(key)!.row)) updateIndex(index, group, key, true);
    this.groupIndexes.set(name, { model, gameId, groupsOf, index });
    return index;
  }

  /** A missing row is absent only when its fields belong to the completed snapshot scope. */
  absenceKnown(model: NativeModelName, row: Record<string, unknown>): NativeFactResult<true> {
    const unknown = this.scopeUnknown(model, row);
    return unknown ? { unknown } : { known: true };
  }

  private scopeUnknown(model: NativeModelName, row: Record<string, unknown>): string | undefined {
    const placed = this.scopePlacement(model, row);
    if (placed.unknown) return placed.unknown;
    return placed.known === "outside" ? `OUTSIDE_SNAPSHOT_SCOPE: ${model}` : undefined;
  }

  private scopePlacement(model: NativeModelName, row: Record<string, unknown>): NativeFactResult<"inside" | "outside"> {
    const snapshot = this.snapshot;
    if (!snapshot?.complete || snapshot.gameId !== Number(row.game_id))
      return { unknown: `INCOMPLETE_SNAPSHOT: ${model}` };
    if (snapshot.actor === undefined) return { unknown: `INCOMPLETE_ACTOR_SNAPSHOT: ${model}` };
    const result = isExpeditionScopedModel(model)
      ? this.subscriptionScope()
      : { known: { actor: snapshot.actor ?? undefined } };
    if (!result.known) return result;
    return { known: rowInGameSyncScope(model, row, result.known) ? "inside" : "outside" };
  }

  private isSharedRowBeyondParent(
    model: NativeModelName,
    parent: NativeModelName,
    parentKeys: Record<string, unknown>,
  ) {
    return isSharedGameSyncModel(model) && this.scopePlacement(parent, parentKeys).known === "outside";
  }

  private absenceUnknown(model: NativeModelName, keys: object, absence: DeclaredAbsence): string | undefined {
    const key = keys as Record<string, number | bigint>;
    const outside = this.scopeUnknown(model, key);
    if (outside) return outside;
    if (absence.parent) {
      const parentKeys = Object.fromEntries(
        Object.entries(absence.parentKeys!).map(([parent, child]) => [parent, key[child]]),
      );
      if (
        !this.get(absence.parent, parentKeys as NativeKeys[typeof absence.parent]) &&
        !this.isSharedRowBeyondParent(model, absence.parent, parentKeys)
      )
        return `UNKNOWN_PARENT: ${model} requires ${absence.parent}`;
    }
    return undefined;
  }

  *rows<M extends NativeModelName>(model: M): IterableIterator<NativeRows[M]> {
    for (const value of this.models.get(model)?.values() ?? []) yield value.row as NativeRows[M];
  }

  *entries<M extends NativeModelName>(model: M): IterableIterator<readonly [string, NativeRows[M]]> {
    for (const [key, value] of this.models.get(model) ?? []) yield [key, value.row as NativeRows[M]];
  }

  *inGame<M extends NativeModelName>(model: M, gameId: number): IterableIterator<NativeRows[M]> {
    for (const key of this.gameKeys.get(`${model}:${gameId}`) ?? [])
      yield this.models.get(model)!.get(key)!.row as NativeRows[M];
  }

  *structuresOwnedBy(gameId: number, owner: bigint): IterableIterator<NativeRows["Structure"]> {
    for (const key of this.ownerKeys.get(`${gameId}:${owner}`) ?? [])
      yield this.models.get("Structure")!.get(key)!.row as NativeRows["Structure"];
  }

  *armiesAtHome(gameId: number, home: number | bigint): IterableIterator<NativeRows["ExplorerTroops"]> {
    for (const key of this.armyHomeKeys.get(`${gameId}:${home}`) ?? [])
      yield this.models.get("ExplorerTroops")!.get(key)!.row as NativeRows["ExplorerTroops"];
  }

  revealedInRegion(
    gameId: number,
    spacing: number,
    region: { col: number; row: number },
  ): IterableIterator<NativeRows["TileOpt"]> {
    return this.rowsInGroup("TileOpt", gameId, `region:${spacing}`, `${region.col}:${region.row}`, (tile) => [
      `${Math.floor(tile.col / spacing)}:${Math.floor(tile.row / spacing)}`,
    ]);
  }

  spiresAt(gameId: number, col: number, row: number): IterableIterator<NativeRows["ExpeditionSpire"]> {
    return this.rowsInGroup("ExpeditionSpire", gameId, "tile", `${col}:${row}`, (spire) =>
      spire.location ? [`${spire.location.x}:${spire.location.y}`] : [],
    );
  }

  sitesAt(gameId: number, col: number, row: number, alt: boolean): IterableIterator<NativeRows["ExpeditionSite"]> {
    return this.rowsInGroup("ExpeditionSite", gameId, "tile", `${col}:${row}:${alt}`, (site) => [
      `${site.col}:${site.row}:${site.alt}`,
    ]);
  }

  private *rowsInGroup<M extends NativeModelName>(
    model: M,
    gameId: number,
    grouping: string,
    group: string,
    groupsOf: (row: NativeRows[M]) => readonly string[],
  ): IterableIterator<NativeRows[M]> {
    const index = this.groupIndex(`${grouping}:${model}:${gameId}`, model, gameId, (row) =>
      groupsOf(row as NativeRows[M]),
    );
    for (const key of index.get(group) ?? []) yield this.models.get(model)!.get(key)!.row as NativeRows[M];
  }

  entityOccupancy(gameId: number, entityId: number | bigint): NativeRows["TileOccupancy"] | undefined {
    const keys = this.spatialKeys.get(`${gameId}:${entityId}`);
    if (!keys?.size) return undefined;
    if (keys.size !== 1) throw new Error(`Multiple native positions for entity ${gameId}:${entityId}`);
    const key = keys.values().next().value!;
    return this.models.get("TileOccupancy")!.get(key)!.row as NativeRows["TileOccupancy"];
  }

  subscribe(listener: (changes: readonly NativeFactChange[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** One write: every fact, then the removal of each retained model's rows the write does not keep. */
  applyFacts(facts: readonly GameSyncFact[], retain?: GameSyncRetainedKeys): void {
    const pending: PendingChanges = new Map();
    const assignedKeys = new Map<string, string>();
    let dayless: GameSyncScope | undefined;
    const daylessScope = () => (dayless ??= this.daylessScope());
    for (const fact of facts) {
      const model = requireModel(fact.model);
      const id = wireId(fact.key);
      if (fact.value !== null) {
        this.stageFact(pending, assignedKeys, model, id, fact.value);
        this.lastDayRows.delete(`${model}:${id}`);
      } else if (this.leavesWithTheLastDay(pending, model, id, daylessScope)) {
        this.lastDayRows.set(`${model}:${id}`, { model, id });
        this.scopeCache = undefined;
      } else this.stageRemoval(pending, model, id);
    }
    for (const [name, keys] of retain ?? []) this.stageUnretained(pending, requireModel(name), keys);
    if (retain) this.lastDayRows.clear();
    else if (!this.raceHasEnded(pending)) this.releaseLastDay(pending);
    const changes = this.commit(pending);
    if (changes.length) {
      this.revision += 1;
      notifyEach("NativeFactStore", this.listeners, changes);
    }
  }

  private raceHasEnded(pending: PendingChanges): boolean {
    const gameId = this.snapshot?.gameId;
    if (gameId === undefined) return false;
    const key = factKey("RaceResult", { game_id: gameId });
    const written = [...(pending.get("RaceResult")?.values() ?? [])].find((fact) => fact.key === key);
    return written ? written.current !== undefined : this.get("RaceResult", { game_id: gameId }) !== undefined;
  }

  private daylessScope(): GameSyncScope | undefined {
    const rules = this.snapshot && readExpeditionRules(this, this.snapshot.gameId);
    return rules ? this.deriveSubscriptionScope(rules.startMainAt - 1).known : undefined;
  }

  private leavesWithTheLastDay(
    pending: PendingChanges,
    model: NativeModelName,
    id: string,
    daylessScope: () => GameSyncScope | undefined,
  ): boolean {
    if (!isExpeditionScopedModel(model) || !this.raceHasEnded(pending)) return false;
    const key = this.wireKeys.get(model)?.get(id);
    const row = pending.get(model)?.get(id)?.current ?? (key && this.models.get(model)?.get(key)?.row);
    const scope = row && daylessScope();
    return !!scope && !rowInGameSyncScope(model, row as Record<string, unknown>, scope);
  }

  private releaseLastDay(pending: PendingChanges): void {
    for (const { model, id } of this.lastDayRows.values()) this.stageRemoval(pending, model, id);
    this.lastDayRows.clear();
  }

  subscribeEvents(listener: (event: GameSyncEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  // The runtime deduplicates effects; confirmation promotions only update its history callback.
  applyEvent(event: GameSyncEvent): void {
    notifyEach("NativeFactStore", this.eventListeners, event);
  }

  private stageFact(
    pending: PendingChanges,
    assignedKeys: Map<string, string>,
    model: NativeModelName,
    id: string,
    value: Record<string, unknown>,
  ): void {
    const row = decodeNativeRow(model, value);
    const key = factKey(model, row);
    const existingKey = this.wireKeys.get(model)?.get(id);
    const existingId = this.models.get(model)?.get(key)?.wireId;
    const assignment = `${model}:${key}`;
    if (
      (existingKey !== undefined && existingKey !== key) ||
      (existingId !== undefined && existingId !== id) ||
      (assignedKeys.has(assignment) && assignedKeys.get(assignment) !== id)
    )
      throw new Error(`Conflicting native keys for ${model}`);
    const prior = pending.get(model)?.get(id);
    if (prior && prior.key !== key) throw new Error(`Changed native keys for ${model}`);
    assignedKeys.set(assignment, id);
    this.pendingModel(pending, model).set(id, { key, current: row });
  }

  private stageUnretained(pending: PendingChanges, model: NativeModelName, retained: ReadonlySet<string>): void {
    const kept = new Set([...retained].map(wireId));
    for (const id of this.wireKeys.get(model)?.keys() ?? []) if (!kept.has(id)) this.stageRemoval(pending, model, id);
  }

  private stageRemoval(pending: PendingChanges, model: NativeModelName, id: string): void {
    const key = pending.get(model)?.get(id)?.key ?? this.wireKeys.get(model)?.get(id);
    if (key !== undefined) this.pendingModel(pending, model).set(id, { key });
  }

  private pendingModel(pending: PendingChanges, model: NativeModelName): Map<string, PendingFact> {
    let changes = pending.get(model);
    if (!changes) pending.set(model, (changes = new Map()));
    return changes;
  }

  private commit(pending: PendingChanges): readonly NativeFactChange[] {
    const changes: NativeFactChange[] = [];
    for (const [model, rows] of pending) {
      let values = this.models.get(model);
      let keys = this.wireKeys.get(model);
      if (!values) this.models.set(model, (values = new Map()));
      if (!keys) this.wireKeys.set(model, (keys = new Map()));
      for (const [id, { key, current }] of rows) {
        const previous = values.get(key)?.row;
        if (!previous && !current) continue;
        if (previous && current && isSameFact(previous, current)) continue;
        this.index(model, key, previous, current);
        if (current) {
          values.set(key, { row: current, wireId: id });
          keys.set(id, key);
        } else {
          values.delete(key);
          keys.delete(id);
        }
        changes.push(Object.freeze({ model, key, previous, current }) as NativeFactChange);
      }
    }
    return Object.freeze(changes);
  }

  private index(model: NativeModelName, key: string, previous: Fact | undefined, current: Fact | undefined): void {
    for (const grouped of this.groupIndexes.values()) {
      if (grouped.model !== model) continue;
      const before = previous && gameIdOf(previous) === grouped.gameId ? previous : undefined;
      const after = current && gameIdOf(current) === grouped.gameId ? current : undefined;
      for (const group of before ? grouped.groupsOf(before) : []) updateIndex(grouped.index, group, key, false);
      for (const group of after ? grouped.groupsOf(after) : []) updateIndex(grouped.index, group, key, true);
    }
    if (definitions[model].scope === "game")
      updateMembership(
        this.gameKeys,
        key,
        previous && `${model}:${gameIdOf(previous)}`,
        current && `${model}:${gameIdOf(current)}`,
      );
    if (model === "Structure") {
      const before = previous as NativeRows["Structure"] | undefined;
      const after = current as NativeRows["Structure"] | undefined;
      updateMembership(
        this.ownerKeys,
        key,
        before && `${before.game_id}:${before.owner}`,
        after && `${after.game_id}:${after.owner}`,
      );
    }
    if (model === "ExplorerTroops") {
      const before = previous as NativeRows["ExplorerTroops"] | undefined;
      const after = current as NativeRows["ExplorerTroops"] | undefined;
      updateMembership(
        this.armyHomeKeys,
        key,
        before && `${before.game_id}:${before.owner}`,
        after && `${after.game_id}:${after.owner}`,
      );
    }
    if (model === "TileOccupancy") {
      const before = previous as NativeRows["TileOccupancy"] | undefined;
      const after = current as NativeRows["TileOccupancy"] | undefined;
      updateMembership(
        this.spatialKeys,
        key,
        before && hasSingleTilePosition(before) ? `${before.game_id}:${before.entity_id}` : undefined,
        after && hasSingleTilePosition(after) ? `${after.game_id}:${after.entity_id}` : undefined,
      );
    }
  }
}

/** Decoded rows hold primitives, bigints, frozen arrays and records; a redelivered row is no change. */
function isSameFact(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (typeof left !== "object" || typeof right !== "object" || left === null || right === null) return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const leftEntries = Object.entries(left);
  return (
    leftEntries.length === Object.keys(right).length &&
    leftEntries.every(([field, value]) => isSameFact(value, (right as Record<string, unknown>)[field]))
  );
}

function updateMembership(
  index: Map<string, Set<string>>,
  key: string,
  previous: string | undefined,
  current: string | undefined,
): void {
  if (previous === current) return;
  if (previous !== undefined) updateIndex(index, previous, key, false);
  if (current !== undefined) updateIndex(index, current, key, true);
}

function updateIndex(index: Map<string, Set<string>>, group: string, key: string, adding: boolean): void {
  const entries = index.get(group);
  if (adding) {
    if (entries) entries.add(key);
    else index.set(group, new Set([key]));
  } else if (entries) {
    entries.delete(key);
    if (!entries.size) index.delete(group);
  }
}

function requireModel(name: string): NativeModelName {
  if (!Object.hasOwn(definitions, name)) throw new Error(`Unknown native fact ${name}`);
  return name as NativeModelName;
}

function gameIdOf(row: Fact): number {
  return "game_id" in row ? row.game_id : 0;
}

function factKey(model: NativeModelName, keys: object): string {
  return definitions[model].keys
    .flatMap((field) =>
      keyParts((keys as Record<string, unknown>)[field], definitions[model].fields[field], `${model}.${field}`),
    )
    .join(":");
}

function zeroValue(type: WireType): unknown {
  if (type === "boolean") return false;
  if (typeof type === "string") return 0;
  if (Array.isArray(type)) return [];
  if ("option" in type) return null;
  if ("enum" in type) return (type.enum as readonly string[])[0];
  if ("variants" in type) {
    const [name, payload] = Object.entries(type.variants)[0];
    return { [name]: zeroValue(payload as WireType) };
  }
  return Object.fromEntries(Object.entries(type).map(([field, member]) => [field, zeroValue(member as WireType)]));
}

function keyParts(value: unknown, type: WireType, path: string): string[] {
  // An enum key (an army's running relic is keyed by its kind) is its variant's name, checked against the variants.
  if (typeof type === "object" && "enum" in type) return [String(compileDecoder(type, path)(value))];
  if (typeof type !== "string") {
    if (!value || typeof value !== "object") throw new Error(`Invalid native key ${path}`);
    return Object.entries(type).flatMap(([field, member]) =>
      keyParts((value as Record<string, unknown>)[field], member as WireType, `${path}.${field}`),
    );
  }
  const decoded = compileDecoder(type, path)(value);
  return [typeof decoded === "boolean" ? (decoded ? "1" : "0") : String(decoded)];
}

function wireId(value: string): string {
  return value
    .split(":")
    .map((felt) => `0x${integer(felt, (1n << 251n) + 17n * (1n << 192n) + 1n, "row key").toString(16)}`)
    .join(":");
}
