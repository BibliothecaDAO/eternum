import type { NativeEventLayout, NativeMember, NativeModel, NativeSchema } from "./schema";
import { tupleTypes } from "./serde";

const same = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);

/** Why a chain that serves one schema cannot take the next: empty when every row and event it holds still decodes. */
export function schemaGrowthRefusals(served: NativeSchema, next: NativeSchema): string[] {
  return [
    ...refusedSettings(served, next),
    ...refused("model", served.models, next.models, modelName, modelShape),
    ...refused("event", served.games.events, next.games.events, eventName, eventShape),
    ...refused("event projection", served.events, next.events, projectionName, projectionShape),
    ...refusedTypes(served, next),
  ];
}

const SETTINGS = ["version", "encoding", "modelIdentity", "memberIdentity", "tilePackingConstants"] as const;

function refusedSettings(served: NativeSchema, next: NativeSchema): string[] {
  return SETTINGS.filter((name) => !same(served[name], next[name])).map((name) => `${name} changed`);
}

function refused<Item>(
  kind: string,
  served: Item[],
  next: Item[],
  name: (item: Item) => string,
  shape: (item: Item) => unknown,
): string[] {
  const kept = new Map(next.map((item) => [name(item), item]));
  return served.flatMap((item) => {
    const match = kept.get(name(item));
    if (!match) return [`${kind} ${name(item)} removed`];
    return same(shape(item), shape(match)) ? [] : [`${kind} ${name(item)} changed`];
  });
}

const fields = (members: NativeMember[]) => members.map(({ name, type }) => [name, type]);

const modelName = (model: NativeModel) => model.name;
const modelShape = ({ identity, scope, emitterKey, derivedFrom, keys, members }: NativeModel) => ({
  identity,
  scope,
  emitterKey,
  derivedFrom,
  keys: fields(keys),
  members: fields(members),
});

const eventName = ({ name, prefix }: NativeEventLayout) => `${name} at ${prefix.join(":")}`;
const eventShape = ({ members }: NativeEventLayout) => members.map(({ name, type, kind }) => [name, type, kind]);

type Projection = NativeSchema["events"][number];
const projectionName = ({ name }: Projection) => name;
const projectionShape = ({ scope, version }: Projection) => ({ scope, version });

function refusedTypes(served: NativeSchema, next: NativeSchema): string[] {
  return rowTypes(served).flatMap((name) => {
    const before = served.types[name];
    const after = next.types[name];
    if (after?.type !== before.type) return [`type ${name} ${after ? "changed" : "removed"}`];
    if (before.type === "struct" && after.type === "struct")
      return same(fields(before.members), fields(after.members)) ? [] : [`type ${name} changed`];
    if (before.type === "enum" && after.type === "enum") return refusedVariants(name, before.variants, after.variants);
    return [];
  });
}

/** An enum may gain variants: the ones a row can already hold keep their tag, name and payload. */
function refusedVariants(name: string, served: NativeMember[], next: NativeMember[]): string[] {
  const kept = new Map(tagged(next));
  return tagged(served)
    .filter(([tag, variant]) => !same(kept.get(tag), variant))
    .map(([, [variant]]) => `type ${name} changed its variant ${variant}`);
}

const tagged = (variants: NativeMember[]) =>
  variants.map(({ name, type, wireId }, ordinal) => [wireId ?? ordinal, [name, type]] as const);

function rowTypes(schema: NativeSchema): string[] {
  const found = new Set<string>();
  const visit = (type: string): void => {
    const span = /^core::array::(?:Span|Array)::<(.+)>$/.exec(type);
    if (span) return visit(span[1]);
    if (type.startsWith("(") && type !== "()") return tupleTypes(type).forEach(visit);
    const definition = schema.types[type];
    if (!definition || found.has(type)) return;
    found.add(type);
    (definition.type === "struct" ? definition.members : definition.variants).forEach((member) => visit(member.type));
  };
  for (const { keys, members } of schema.models) [...keys, ...members].forEach(({ type }) => visit(type));
  for (const { members } of schema.games.events) members.forEach(({ type }) => visit(type));
  return [...found];
}
