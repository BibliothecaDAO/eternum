import {
  gameSyncScopeKeys,
  isClientGameSyncModel,
  isSharedGameSyncModel,
  rowInGameSyncScope,
  type GameSyncScope,
} from "@bibliothecadao/eternum/game-sync-models";
import type { PublishedBody, SnapshotOverlayDiff } from "./game-stream";
import type { FoldDelete, FoldSet, GameSnapshot } from "./types";
import type { HomeRing } from "./home-ring";
import { movesSubscriptionScope, SCOPE_INPUT_MODELS, scopeInputInterest, scopeStreamKeys } from "./subscription-keys";
import type { ModelRegistry } from "./model-registry";
import type { WorldFold } from "./world-fold";

const identity = (row: FoldDelete) => `${row.model}:${row.key}`;
const scopeIdentity = (scope: GameSyncScope) =>
  JSON.stringify(scope, (_key, value) => (value instanceof Set ? [...value].sort() : value));

interface HeldScope {
  scope: GameSyncScope;
  key: string;
}

/** Replaces game-wide delivery; retains membership keys, never a second copy of current facts. */
export class GameSubscription {
  /** The persistent rows the subscriber holds; each is in the published scope, with its current value. */
  private visible = new Map<string, FoldDelete>();
  private publishedScope?: HeldScope;
  private knownScope?: HeldScope & { inputs: ReadonlySet<string>; validUntil: number };
  private interestOf?: { scope: GameSyncScope; keys: ReadonlySet<string> };
  private readonly persistentModels: ReadonlySet<string>;
  /** The client models whose rows depend on the scope: every one but the shared configuration. */
  private readonly scopedModels: readonly string[];

  constructor(
    private readonly gameId: string,
    private readonly actor: string | undefined,
    private readonly fold: (preconfirmed: boolean) => WorldFold,
    private readonly block: () => number,
    private readonly timestamp: () => number,
    registry: ModelRegistry,
    private readonly ring?: Pick<HomeRing, "rows" | "row">,
    private readonly visit?: string,
  ) {
    this.persistentModels = new Set(
      registry.persistent
        .filter(({ definition }) => definition.deletion === "component")
        .map(({ definition }) => definition.name),
    );
    this.scopedModels = registry.persistent
      .map(({ definition }) => definition.name)
      .filter((model) => isClientGameSyncModel(model) && !isSharedGameSyncModel(model));
  }

  public snapshot(): GameSnapshot {
    // Bootstrap from confirmed rows; subsequent rebases use the view held by the overlay ledger.
    const held = this.heldScope();
    const snapshot = this.scopeSnapshot(false, held.scope);
    this.remember(snapshot, held);
    return snapshot;
  }

  public overlay(diffs: SnapshotOverlayDiff[]): SnapshotOverlayDiff[] {
    return diffs
      .flatMap((diff) => this.project({ ...diff, preconfirmed: true, type: "diff" }))
      .filter((body): body is Extract<PublishedBody, { type: "diff" }> => body.type === "diff");
  }

  public get expedition(): boolean {
    return this.scope().expedition !== undefined;
  }

  /** Every key that reaches the scope subscribers currently hold. */
  public interest(): ReadonlySet<string> {
    const scope = this.scope();
    if (this.interestOf?.scope !== scope) this.interestOf = { scope, keys: scopeStreamKeys(scope) };
    return this.interestOf.keys;
  }

  public project(body: PublishedBody): PublishedBody[] {
    this.forgetMovedScope(body);
    if (body.type === "tx") return [body];
    const held = this.heldScope();
    if (this.publishedScope?.key !== held.key) return this.replaceScope(body, held);
    const { scope } = held;
    if (body.type === "head") return [body];
    const set: FoldSet[] = [];
    const del = body.del.filter((row) => this.visible.has(identity(row)));
    for (const row of body.set)
      if (rowInGameSyncScope(row.model, row.value, scope)) {
        if (!this.repeatsShownRingRow(row)) set.push(row);
        // A change that moves a held row out of the scope takes it from the subscriber.
      } else if (this.visible.has(identity(row))) del.push({ model: row.model, key: row.key });
    this.track(set, del);
    return set.length || del.length ? [{ ...body, set, del }] : [];
  }

  private scope(): GameSyncScope {
    return this.heldScope().scope;
  }

  private heldScope(): HeldScope {
    const timestamp = this.timestamp();
    const known = this.knownScope;
    if (known && timestamp < known.validUntil) return known;
    const fold = this.fold(true);
    const scope = fold.subscriptionScope(this.gameId, this.actor, timestamp, this.visit);
    const key = scopeIdentity(scope);
    const validUntil = fold.scopeValidUntil(this.gameId, timestamp);
    this.knownScope =
      known?.key === key ? { ...known, validUntil } : { scope, key, inputs: scopeInputInterest(scope), validUntil };
    return this.knownScope;
  }

  /**
   * The published change is already in the fold: forget any scope it can have moved. An overlay reset needs nothing
   * here: what it reverts or confirms is published as diffs of its own.
   */
  private forgetMovedScope(body: PublishedBody): void {
    if (body.type !== "diff" || !this.knownScope) return;
    const { scope, inputs } = this.knownScope;
    const moved =
      body.set.some((row) => movesSubscriptionScope(inputs, row, scope.expedition?.spacing)) ||
      body.del.some((row) => SCOPE_INPUT_MODELS.has(row.model) && this.visible.has(identity(row)));
    if (moved) this.knownScope = { ...this.knownScope, validUntil: Number.NEGATIVE_INFINITY };
  }

  /**
   * A scope change sends what it changes. Between two expedition scopes on one grid, the keys decide it (scopeChange);
   * any other change re-sends the scope's rows (wholeScope).
   */
  private replaceScope(body: Extract<PublishedBody, { type: "diff" | "head" }>, held: HeldScope): PublishedBody[] {
    const { scope, key } = held;
    const from = this.publishedScope?.scope;
    const { set, del } =
      from && changesByKeys(from, scope) ? this.scopeChange(from, scope, body) : this.wholeScope(scope, body);
    this.publishedScope = { scope, key };
    this.track(set, del);
    const diff: PublishedBody = {
      type: "diff",
      block: body.block,
      preconfirmed: body.preconfirmed,
      set,
      del,
      ...(body.type === "diff" && body.transaction_hash ? { transaction_hash: body.transaction_hash } : {}),
    };
    return body.type === "head" ? [diff, body] : [diff];
  }

  /**
   * A row is in a scope when its keys meet the scope's, and every row the subscriber holds is in the published scope
   * with its current value. So only the keys the scope gains bring rows, and only the keys it loses can take a held row
   * away; the held rows that stay are not sent again. This diff's own rows go out as in any diff.
   */
  private scopeChange(from: GameSyncScope, to: GameSyncScope, body: Extract<PublishedBody, { type: "diff" | "head" }>) {
    const fold = this.fold(true);
    const spacing = to.expedition!.spacing;
    const fromKeys = gameSyncScopeKeys(from);
    const toKeys = gameSyncScopeKeys(to);
    const gained = new Set([...toKeys].filter((key) => !fromKeys.has(key)));
    const lost = new Set([...fromKeys].filter((key) => !toKeys.has(key)));
    const set = new Map<string, FoldSet>();
    const del = new Map<string, FoldDelete>();
    for (const row of [
      ...fold.scopeKeyRows(this.gameId, spacing, gained, this.scopedModels),
      ...this.unwrittenRing(to),
    ])
      if (!this.visible.has(identity(row))) set.set(identity(row), row);
    for (const row of [
      ...fold.scopeKeyRows(this.gameId, spacing, lost, this.scopedModels),
      ...this.unwrittenRing(from),
    ])
      if (this.visible.has(identity(row)) && !rowInGameSyncScope(row.model, row.value, to))
        del.set(identity(row), { model: row.model, key: row.key });
    if (body.type === "diff") {
      for (const row of body.set)
        if (rowInGameSyncScope(row.model, row.value, to)) set.set(identity(row), row);
        else if (this.visible.has(identity(row))) del.set(identity(row), { model: row.model, key: row.key });
      for (const row of body.del) if (this.visible.has(identity(row))) del.set(identity(row), row);
    }
    return { set: [...set.values()], del: [...del.values()] };
  }

  /**
   * The scope's rows, re-sent: shared rows (the game's configuration) are in every scope, so the subscriber keeps the
   * copies it holds and none is sent or deleted again.
   */
  private wholeScope(scope: GameSyncScope, body: Extract<PublishedBody, { type: "diff" | "head" }>) {
    const snapshot = this.scopeSnapshot(true, scope, this.scopedModels);
    const set = snapshot.models.flatMap(({ model, rows }) => rows.map((row) => ({ ...row, model })));
    const next = new Set(set.map(identity));
    const del = [...this.visible.entries()]
      .filter(([key, row]) => !isSharedGameSyncModel(row.model) && !next.has(key))
      .map(([, row]) => row);
    if (body.type === "diff") {
      // Events are not snapshot rows; keep this receipt's scoped ephemera beside its atomic state update. Shared rows
      // this diff changes reach every scope, so they pass through as in any diff.
      for (const row of body.set)
        if (
          isSharedGameSyncModel(row.model) ||
          (!this.persistentModels.has(row.model) && rowInGameSyncScope(row.model, row.value, scope))
        )
          set.push(row);
      for (const row of body.del)
        if (isSharedGameSyncModel(row.model) && this.visible.has(identity(row))) del.push(row);
    }
    return { set, del };
  }

  private remember(snapshot: GameSnapshot, { scope, key }: HeldScope): void {
    this.visible.clear();
    for (const { model, rows } of snapshot.models)
      for (const row of rows) this.visible.set(identity({ model, key: row.key }), { model, key: row.key });
    this.publishedScope = { scope, key };
  }

  private track(set: FoldSet[], del: FoldDelete[]): void {
    for (const row of set)
      if (this.persistentModels.has(row.model)) this.visible.set(identity(row), { model: row.model, key: row.key });
    for (const row of del) this.visible.delete(identity(row));
  }

  /** The fold's snapshot for this scope, with the home-ring tiles the chain has not written yet. */
  private scopeSnapshot(preconfirmed: boolean, scope: GameSyncScope, only?: readonly string[]): GameSnapshot {
    const snapshot = this.fold(preconfirmed).subscriptionSnapshot(this.gameId, this.block(), scope, only);
    const ring = (this.ring?.rows(this.gameId, scope, this.timestamp()) ?? []).filter((row) =>
      rowInGameSyncScope(row.model, row.value, scope),
    );
    const tiles = snapshot.models.find(({ model }) => model === RING_MODEL);
    const written = new Set(tiles?.rows.map(({ key }) => key));
    // A tile the chain has written is a fact of the fold; the rule's copy of it is never shown beside it.
    const unwritten = ring.filter(({ key }) => !written.has(key)).map(({ key, value }) => ({ key, value }));
    if (unwritten.length === 0) return snapshot;
    const models = tiles
      ? snapshot.models.map((entry) => (entry === tiles ? { ...entry, rows: [...entry.rows, ...unwritten] } : entry))
      : [...snapshot.models, { model: RING_MODEL, rows: unwritten }];
    return { ...snapshot, models };
  }

  /** The scope's home-ring tiles the chain has not written yet; a written tile is a row of the fold. */
  private unwrittenRing(scope: GameSyncScope): FoldSet[] {
    const fold = this.fold(true);
    return (this.ring?.rows(this.gameId, scope, this.timestamp()) ?? []).filter(
      (row) => rowInGameSyncScope(row.model, row.value, scope) && fold.currentRow(row.model, row.key) === undefined,
    );
  }

  /** The chain writing a ring tile this subscription already shows, with the same value, changes nothing for it. */
  private repeatsShownRingRow(row: FoldSet): boolean {
    const ringRow = this.ring?.row(row.key);
    return (
      ringRow !== undefined &&
      this.visible.has(identity(row)) &&
      JSON.stringify(ringRow.value) === JSON.stringify(row.value)
    );
  }
}

const RING_MODEL = "TileOpt";

/** Two expedition scopes on one grid hold rows by the same kind of keys, so the keys alone decide a change between them. */
const changesByKeys = (from: GameSyncScope, to: GameSyncScope): boolean =>
  from.expedition !== undefined &&
  to.expedition !== undefined &&
  from.expedition.spacing === to.expedition.spacing &&
  from.actor === to.actor;
