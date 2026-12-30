import schemaJson from "../schema/schema.json";
import setFixture from "../schema/fixtures/row-set.json";
import type { NativeRows } from "../schema/client.gen";
import { gameRegistryRow, type GameRegistryWire } from "../../../../packages/core/src/test-support/game-registry";
import { releaseLine } from "../../../../packages/core/src/test-support/releases";
import type { RpcEvent } from "./decoder";
import { toJsonValue, type DecodedRecord } from "./json";
import { nativeRowKey } from "./row-key";
import type { NativeManifest, NativeSchema } from "./schema";
import { decodeMembers, encodeMembers } from "./serde";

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
    current: {
      1: {
        releaseId: 1,
        migrationClassHash: "0x0",
        logic: Object.fromEntries(schema.logicClasses.map(({ name }) => [name, "0x123"])),
      },
    },
  },
};
export const raw = (event: RpcEvent) => ({
  ...event,
  block_number: 10,
  transaction_hash: "0x55",
  transaction_index: 0,
  event_index: 0,
});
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

export function battleEvent(attacker = "7", defender = "8", timestamp = "1920", gameId = "1"): RpcEvent {
  const layout = schema.games.events.find((event) => event.name === "BattleEvent")!;
  return {
    from_address: manifest.world.address,
    keys: [...layout.prefix, "2", gameId, attacker, defender, "2", "3"],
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

interface CheckpointRow {
  entity_id: string;
  key: unknown;
  value: unknown;
}

function checkpointRow(event: RpcEvent): CheckpointRow & { model: string } {
  const identity = BigInt(event.keys.at(-1)!);
  const model = schema.models.find((candidate) => BigInt(candidate.identity) === identity)!;
  const keyCount = Number(event.data[0]);
  const keys = event.data.slice(1, keyCount + 1);
  return {
    model: model.name,
    entity_id: nativeRowKey(keys),
    key: toJsonValue(decodeMembers(schema, model.keys, keys)),
    value: toJsonValue(decodeMembers(schema, model.members, event.data.slice(keyCount + 2))),
  };
}

export function checkpointOf(rowEvents: RpcEvent[]) {
  const rows = Map.groupBy(rowEvents.map(checkpointRow), ({ model }) => model);
  return {
    version: 2,
    native_schema_identity: schema.identity,
    world_address: `0x${BigInt(manifest.world.address).toString(16)}`,
    models: schema.models.map(({ name }) => ({
      model: name,
      rows: (rows.get(name) ?? []).map(({ model: _, ...row }) => row),
    })),
  };
}
