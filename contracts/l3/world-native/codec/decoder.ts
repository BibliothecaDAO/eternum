import { readsSchema } from "./readable-schemas";
import type { DecodedRecord } from "./json";
import { decodeMembers } from "./serde";
import { schemaIdentity, type NativeEventLayout, type NativeManifest, type NativeSchema } from "./schema";

export interface RpcEvent {
  from_address: string;
  keys: string[];
  data: string[];
}

export interface NativeRawEvent extends RpcEvent {
  block_number: number | null;
  transaction_hash: string;
  transaction_index: number;
  event_index: number;
}

interface DecodedEventBase {
  model: string;
  key: DecodedRecord;
}

export type DecodedNativeEvent = DecodedEventBase &
  (
    | { kind: "set" | "event"; value: DecodedRecord }
    | { kind: "update-member"; member: string; value: unknown }
    | { kind: "delete" }
  );

const normalizeFelt = (value: string): string => `0x${BigInt(value).toString(16)}`;

export class NativeReleaseSchemaUnavailable extends Error {
  constructor(
    readonly releaseId: string,
    readonly schemaIdentity: string | undefined,
  ) {
    super(`Native release ${releaseId} requires unavailable schema ${schemaIdentity ?? "unknown"}`);
    this.name = "NativeReleaseSchemaUnavailable";
  }
}

export class NativeDecoder {
  private readonly emitter: string;
  private readonly layouts: NativeEventLayout[];
  private readonly schema: NativeSchema;

  constructor(readonly manifest: NativeManifest) {
    const release = manifest.native;
    if (release.version !== 2 || !Number.isSafeInteger(release.deploymentBlock) || release.deploymentBlock < 0)
      throw new Error("Invalid native release");
    for (const [identity, schema] of Object.entries(release.schemas)) {
      if (
        schema.version !== 2 ||
        schema.encoding !== "cairo-serde" ||
        identity !== schema.identity ||
        schemaIdentity(schema) !== identity
      )
        throw new Error("Native schema identity mismatch");
    }
    const active = release.schemas[release.activeSchema];
    if (!active) throw new Error(`Missing native schema ${release.activeSchema}`);
    this.schema = active;
    this.emitter = normalizeFelt(manifest.world.address);
    if (BigInt(this.emitter) === 0n) throw new Error("Zero Games emitter");
    const slots = active.logicClasses
      .map(({ name }) => name)
      .sort()
      .join();
    if (Object.values(release.current).some(({ logic }) => Object.keys(logic).sort().join() !== slots))
      throw new Error("Native logic class set mismatch");
    this.layouts = active.games.events;
  }

  decode(event: NativeRawEvent): DecodedNativeEvent {
    if (normalizeFelt(event.from_address) !== this.emitter)
      throw new Error(`Foreign native emitter ${event.from_address}`);
    const schema = this.schema;
    const layout = this.layouts.find((candidate) =>
      candidate.prefix.every((key, index) => BigInt(key) === BigInt(event.keys[index] ?? -1)),
    );
    if (!layout) throw new Error("Unknown native event prefix");
    return schema.events.some((projection) => projection.name === layout.name)
      ? decodeEvent(event, schema, layout)
      : this.decodeRow(event, schema, layout);
  }

  private decodeRow(event: NativeRawEvent, schema: NativeSchema, layout: NativeEventLayout): DecodedNativeEvent {
    const header = event.keys.slice(layout.prefix.length);
    if (BigInt(header[0] ?? -1) !== 1n) throw new Error("Unsupported native event version");
    const model = schema.models.find((model) => BigInt(model.identity) === BigInt(header[1] ?? -1));
    if (!model) throw new Error("Unknown native model");
    if (model.derivedFrom)
      throw new Error(`Native model ${model.name} is derived-only from ${model.derivedFrom}; row events are forbidden`);
    const memberEvent = layout.name === "RowMemberSet";
    if (header.length !== (memberEvent ? 3 : 2)) throw new Error("Malformed native event header");
    const frame = readFrame(event.data, layout.name !== "RowDeleted");
    const key = decodeMembers(schema, model.keys, frame.keys);
    if (model.scope === "game" && BigInt(key.game_id as bigint) === 0n) throw new Error("Reserved native game id");
    if (model.emitterKey && BigInt(key[model.emitterKey] as bigint) !== BigInt(event.from_address))
      throw new Error("Native row names a foreign emitter");
    const base = { model: model.name, key };
    if (layout.name === "RowDeleted") return { ...base, kind: "delete" };
    if (memberEvent) {
      const member = model.members.find((member) => BigInt(member.id!) === BigInt(header[2]));
      if (!member) throw new Error("Unknown native member");
      const value = decodeMembers(schema, [member], frame.values);
      return { ...base, kind: "update-member", member: member.name, value: value[member.name] };
    }
    const value = decodeMembers(schema, model.members, frame.values);
    if (model.name === "GameRelease") this.requireReleaseSchema(String(value.release_id));
    return { ...base, kind: "set", value };
  }

  private requireReleaseSchema(releaseId: string): void {
    const identity = this.manifest.native.releases[releaseId]?.schema;
    if (!readsSchema(this.schema.identity, identity)) throw new NativeReleaseSchemaUnavailable(releaseId, identity);
  }
}

function readFrame(data: string[], withValue: boolean): { keys: string[]; values: string[] } {
  let offset = 0;
  const span = () => {
    const length = Number(BigInt(data[offset++] ?? -1));
    if (!Number.isSafeInteger(length) || length < 0 || length > data.length - offset)
      throw new Error("Malformed native row span");
    const values = data.slice(offset, offset + length);
    offset += length;
    return values;
  };
  const keys = span();
  const values = withValue ? span() : [];
  if (offset !== data.length) throw new Error("Native row has trailing data");
  return { keys, values };
}

function decodeEvent(event: NativeRawEvent, schema: NativeSchema, layout: NativeEventLayout): DecodedNativeEvent {
  const header = event.keys.slice(layout.prefix.length);
  const keyMembers = layout.members.filter((member) => member.kind === "key");
  const versioned = keyMembers[0]?.name === "version";
  const projection = schema.events.find((projection) => projection.name === layout.name);
  if (!projection) throw new Error("Unowned native event");
  if (versioned && BigInt(header[0] ?? -1) !== BigInt(projection.version))
    throw new Error("Unsupported native event version");
  const key = decodeMembers(schema, versioned ? keyMembers.slice(1) : keyMembers, versioned ? header.slice(1) : header);
  if (projection.scope === "game" && BigInt(key.game_id as bigint) === 0n) throw new Error("Reserved native game id");
  const value = decodeMembers(
    schema,
    layout.members.filter((member) => member.kind === "data"),
    event.data,
  );
  return {
    kind: "event",
    model: layout.name,
    key,
    value: {
      ...value,
      event_position: {
        block_number: event.block_number,
        transaction_hash: normalizeFelt(event.transaction_hash),
        transaction_index: event.transaction_index,
        event_index: event.event_index,
      },
    },
  };
}
