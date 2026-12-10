import schemaJson from "../../../../contracts/l3/world-native/schema/schema.json";
import setFixture from "../../../../contracts/l3/world-native/schema/fixtures/row-set.json";
import { WorldFold } from "../world-fold";
import type { DecodedRecord, FoldCheckpoint, RpcEvent, RpcReceipt } from "../types";
import type { NativeRows } from "../../../../contracts/l3/world-native/schema/client.gen";
import type { GameDirectorySource } from "../game-directory";
import type { FoldRow } from "../types";
import { decodeMembers, encodeMembers } from "./serde";
import { nativeRowKey } from "./row-key";
import { CairoCustomEnum } from "starknet";
import { NativeDecoder } from "./decoder";
import { NativeIngestion } from "./ingestion";
import type { ReleaseDefinitions } from "./release-definition";
import type { NativeManifest, NativeSchema } from "./schema";
import { buildShardManifest } from "../shard-manifest";
import { gameRegistryRow, type GameRegistryWire } from "../../../../packages/core/src/test-support/game-registry";
import { releaseLine } from "../../../../packages/core/src/test-support/releases";
export const schema = schemaJson as unknown as NativeSchema;
export const manifest: NativeManifest = {
  world: { address: setFixture.deployment.games },
  native: {
    version: 2,
    deploymentBlock: 10,
    activeSchema: schema.identity,
    releases: releaseLine(schema.identity, [1]),
    schemas: { [schema.identity]: schema },
    gamesClassHash: "0x123",
    migrationClassHash: "0x0",
    releaseId: 1,
    logic: Object.fromEntries(schema.logicClasses.map(({ name }) => [name, "0x123"])),
  },
};
export const shardManifest = buildShardManifest(
  {
    ...manifest,
    shard: {
      chainId: "0x4c4142",
      accountClassHash: "0x456",
      contracts: {},
      guardianPublicKey: "0xabc",
      l2GasBound: "0x47868c00",
      vrfPublicKey: { x: "0x1", y: "0x2" },
    },
  },
  { rpcUrl: "https://rpc.shard.test" },
);
export const receipt = (events: RpcEvent[], transaction_hash = "0x55"): RpcReceipt => ({
  transaction_hash,
  events,
  execution_status: "SUCCEEDED",
  finality_status: "ACCEPTED_ON_L2",
});
export const raw = (event: RpcEvent) => ({
  ...event,
  block_number: 10,
  transaction_hash: "0x55",
  transaction_index: 0,
  event_index: 0,
});
export const savedCheckpoint = async (fold: WorldFold): Promise<FoldCheckpoint> => {
  const saved = JSON.parse(await fold.checkpointJson(async () => {})) as FoldCheckpoint;
  return {
    ...saved,
    models: saved.models.map(({ model, rows }) => ({
      model,
      rows: [...rows].sort((left, right) => (left.entity_id < right.entity_id ? -1 : 1)),
    })),
  };
};

export const setup = (definitions?: ReleaseDefinitions) => {
  const decoder = new NativeDecoder(manifest);
  return { decoder, fold: new WorldFold(decoder.registry), native: new NativeIngestion(decoder, definitions) };
};

export function rowEvent(name: string, keys: string[], values: DecodedRecord): RpcEvent {
  const model = schema.models.find((model) => model.name === name)!;
  const layout = schema.games.events.find((event) => event.name === "RowSet")!;
  const felts = encodeMembers(schema, model.members, values);
  return {
    from_address: manifest.world.address,
    keys: [...layout.prefix, "1", model.identity],
    data: [String(keys.length), ...keys, String(felts.length), ...felts],
  };
}

export function gameRegistryEvent(overrides: Partial<GameRegistryWire> = {}): RpcEvent {
  const { game_id, ...values } = gameRegistryRow(overrides);
  return rowEvent("GameRegistry", [String(game_id)], values);
}

/** Named synthetic values: encoding always follows the current schema. */
export const structureValue = {
  owner: 0n,
  base: {
    troop_max_guard_count: 0,
    troop_max_explorer_count: 0,
    created_at: 0,
    category: 0,
    level: 0,
    starting_troops_granted: false,
  },
  resources_packed: 0n,
  metadata: {
    realm_id: 0,
    order: 0,
    has_wonder: false,
    village_realm: 0n,
    mine_kind: 0,
    deepest_depth: 0,
  },
} satisfies Omit<NativeRows["Structure"], "game_id" | "entity_id">;

export function explorerValue(owner: string, count = 0n, amount = 0n, settledAt = 0n): DecodedRecord {
  return {
    owner,
    troops: {
      category: new CairoCustomEnum({ Knight: {} }),
      tier: new CairoCustomEnum({ T1: {} }),
      count,
      stamina: new CairoCustomEnum({ Inline: { amount, settled_at: settledAt, remainder: 0 } }),
      boosts: {
        incr_damage_dealt_percent_num: 0,
        incr_damage_dealt_end_at: 0,
        decr_damage_gotten_percent_num: 0,
        decr_damage_gotten_end_at: 0,
        incr_stamina_regen_percent_num: 0,
        incr_stamina_regen_seconds_left: 0,
        incr_explore_reward_percent_num: 0,
        incr_explore_reward_end_at: 0,
      },
      battle_cooldown_end: 0,
    },
  };
}

/** Unit-test projections enter the fold directly; they are never accepted as chain row events. */
export function chainRowsAfterSeeding(fold: WorldFold, decoder: NativeDecoder, events: RpcEvent[]): RpcEvent[] {
  return events.filter((event) => {
    const model = derivedModelOf(event);
    if (!model) return true;
    const count = Number(event.data[0]);
    fold.apply(decoder.decodeRowSet(model.name, event.data.slice(1, count + 1), event.data.slice(count + 2)));
    return false;
  });
}

export function seedDerivedRows(fold: WorldFold, decoder: NativeDecoder, events: RpcEvent[]): void {
  const chainRows = chainRowsAfterSeeding(fold, decoder, events);
  if (chainRows.length > 0)
    throw new Error(
      "seedDerivedRows takes projections only: apply chain rows with receipt(chainRowsAfterSeeding(...))",
    );
}

const derivedModelOf = (event: RpcEvent) =>
  schema.models.find(
    (model) =>
      model.derivedFrom &&
      BigInt(model.identity) ===
        BigInt(event.keys[schema.games.events.find(({ name }) => name === "RowSet")!.prefix.length + 1] ?? 0),
  );

export function rulesEvent(gameId = "1", dayUnitSeconds = "0", modeRules = 0n) {
  const model = schema.models.find((model) => model.name === "SliceRules")!;
  const defaults = (type: string): string[] => {
    const definition = schema.types[type];
    if (definition?.type === "struct") return definition.members.flatMap(({ type }) => defaults(type));
    if (definition?.type === "enum")
      return [String(definition.variants[0].wireId ?? 0), ...defaults(definition.variants[0].type)];
    if (type === "()") return [];
    return ["0"];
  };
  const values = model.members.flatMap((member) => defaults(member.type));
  const decoded = decodeMembers(schema, model.members, values);
  decoded.day_unit_seconds = BigInt(dayUnitSeconds);
  decoded.mode_rules = modeRules;
  return rowEvent("SliceRules", [gameId], decoded);
}

export function battleEvent(attacker = "7", defender = "8", timestamp = "1920"): RpcEvent {
  const layout = schema.games.events.find((event) => event.name === "BattleEvent")!;
  return {
    from_address: manifest.world.address,
    keys: [...layout.prefix, "2", "1", attacker, defender, "2", "3"],
    data: [
      attacker,
      "0",
      "12",
      "34",
      "0",
      "0x111",
      "0",
      "0",
      "100",
      "90",
      "5",
      "0x222",
      "1",
      "1",
      "80",
      "0",
      "4",
      timestamp,
    ],
  };
}

export function storyTag(name: string): string {
  const type = schema.types["world_native::ownership::Story"];
  if (type.type !== "enum") throw new Error("Missing compiled story enum");
  const variant = type.variants.find((variant) => variant.name === name);
  if (variant?.wireId === undefined) throw new Error(`Unknown story wire ID ${name}`);
  return String(variant.wireId);
}

const schemaModel = (name: string) => {
  const model = schema.models.find((each) => each.name === name);
  if (!model) throw new Error(`Fold has no row collection for ${name}`);
  return model;
};

const rowKeyOf = (name: string, value: Record<string, unknown>): string =>
  nativeRowKey(encodeMembers(schema, schemaModel(name).keys, value as DecodedRecord));

export const rowsFold = (rows: Record<string, Record<string, unknown>[]>): GameDirectorySource => ({
  modelRows: (model) => (rows[model] ?? []).map((value, index) => ({ key: String(index), value })) as FoldRow[],
  keyedRow: (model, keys) => {
    schemaModel(model);
    return (rows[model] ?? []).find((value) => rowKeyOf(model, value) === nativeRowKey(keys));
  },
  structurePosition: () => undefined,
  directoryRevision: () => 0,
});
