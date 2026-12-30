export type StorageLayout = Record<string, string>;
export type CairoSources = Record<string, string>;

const BUILT_IN = new Set(
  "u8 u16 u32 u64 u128 u256 i8 i16 i32 i64 i128 felt252 bool ByteArray ContractAddress ClassHash Option Map".split(" "),
);
const CONVERSION = /impl \w+ of ([\w:]*(?:StorePacking|Into|TryInto))<([^{]*)>\s*\{/g;
const FUNCTION = /\bfn (\w+)\s*(?:<[^(]*>)?\([^{;]*\{/g;
const PACKING_NAME = /^\w*_bits$|^(?:un)?pack(?:_|$)|^(?:en|de)code(?:_|$)/;
const POWERS_OF_TWO = /\b0x[1248]0*\b/g;
const SCALE = /\b[A-Z]\w*_(?:SCALE|FLAG|RANGE)\b/;
const PACKING_CONSTANT = /const (\w+_(?:SCALE|FLAG|RANGE)): [^=]+=([^;]+);/g;
const INLINED_FIELD = /#\[(?:flat|substorage\(v0\))\]/;

type Field = { name: string; type: string; inlined: boolean };
type Definition = { file: string; generics: string[]; fields: Field[]; kind: "node" | "struct" | "enum" };
type Scope = { file: string; generics: Map<string, string> };

export function storageLayout(files: CairoSources): StorageLayout {
  const sources = new Map(Object.entries(files).map(([file, text]) => [file, withoutComments(text)]));
  const definitions = readDefinitions(sources);
  const aliases = readAliases(sources);
  const conversions = readConversions(sources);
  const layout: StorageLayout = readPackings(sources);

  for (const root of storageRoots(sources))
    for (const field of root.fields) place([], field, { file: root.file, generics: new Map() });
  return layout;

  function place(path: string[], field: Field, scope: Scope): void {
    if (field.inlined && field.type.endsWith("::Storage") && !aliases.has(aliasKey(field.type))) return;
    const { type, file } = resolveAlias(field.type, scope);
    const at = field.inlined ? path : [...path, field.name];
    const node = definitionOf(type, file);
    if (node?.kind === "node") {
      const generics = new Map(
        node.generics.map((name, index) => [name, describe(typeArguments(type)[index]!, scope)]),
      );
      for (const inner of node.fields) place(at, inner, { file: node.file, generics });
      return;
    }
    record(at.join("."), describe(type, { ...scope, file }));
  }

  function resolveAlias(type: string, scope: Scope): { type: string; file: string } {
    const alias = aliases.get(aliasKey(type));
    return alias ?? { type, file: scope.file };
  }

  function record(path: string, type: string): void {
    if (layout[path] !== undefined && layout[path] !== type) throw new Error(`Storage ${path} has two types`);
    layout[path] = type;
  }

  function describe(type: string, scope: Scope): string {
    return type.replace(/[A-Za-z_][\w:]*/g, (path) => {
      const name = lastSegment(path);
      const generic = scope.generics.get(path);
      if (generic !== undefined) return generic;
      if (BUILT_IN.has(name)) return name;
      const definition = definitionOf(path, scope.file);
      if (!definition) throw new Error(`Storage type ${path} in ${scope.file} has no definition this check can read`);
      const inner: Scope = { file: definition.file, generics: new Map() };
      const fields = definition.fields.map((field) => `${field.name}: ${describe(field.type, inner)}`).join(", ");
      const converted = (conversions.get(name) ?? []).join(" ");
      return `${definition.kind} ${name} { ${fields} }${converted && ` stored by ${converted}`}`;
    });
  }

  function definitionOf(path: string, file: string): Definition | undefined {
    const name = lastSegment(path.replace(/<.*/s, ""));
    const found = definitions.get(name) ?? [];
    if (found.length < 2) return found[0];
    const owner = path.split("::").at(-2);
    const named = found.filter((definition) =>
      owner ? moduleOf(definition.file) === owner : definition.file === file,
    );
    if (named.length !== 1) throw new Error(`Storage type ${path} in ${file} names ${found.length} definitions`);
    return named[0];
  }
}

export function layoutRefusals(served: StorageLayout, next: StorageLayout): string[] {
  return Object.entries(served).flatMap(([path, type]) => {
    if (next[path] === undefined) return [`storage ${path} removed`];
    return next[path] === type || isGrownTable(type, next[path])
      ? []
      : [`storage ${path} changed: was ${type}, is ${next[path]}`];
  });
}

const isGrownTable = (served: string, next: string): boolean => {
  const before = tableOf(served);
  const after = tableOf(next);
  return (
    before !== null &&
    after !== null &&
    before.subject === after.subject &&
    [...before.arms].every(([arm, value]) => after.arms.get(arm) === value) &&
    new Set(after.arms.values()).size === after.arms.size
  );
};

const tableOf = (text: string): { subject: string; arms: Map<string, string> } | null => {
  const table = /^match (\w+) \{ ((?:[\w:]+ => \w+, )+)\}$/.exec(text);
  if (!table) return null;
  const arms = table[2]!
    .split(", ")
    .filter(Boolean)
    .map((arm) => arm.split(" => ") as [string, string]);
  return { subject: table[1]!, arms: new Map(arms) };
};

const lastSegment = (path: string) => path.split("::").at(-1)!;
const moduleOf = (file: string) => file.split("/").at(-1)!.replace(".cairo", "");
const aliasKey = (type: string) => type.split("::").slice(-2).join("::");
const withoutComments = (text: string) => text.replace(/\/\/[^\n]*/g, "");
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

function readDefinitions(sources: Map<string, string>): Map<string, Definition[]> {
  const definitions = new Map<string, Definition[]>();
  for (const [file, text] of sources)
    for (const match of text.matchAll(
      /((?:#\[[^\n]*\]\s*)*)(?:pub(?:\(crate\))? )?(struct|enum) (\w+)\s*(<[^{]*>)?\s*\{/g,
    )) {
      const [whole, attributes, kind, name, generics] = match;
      if (attributes!.includes("#[storage]")) continue;
      const definition: Definition = {
        file,
        kind: attributes!.includes("storage_node") ? "node" : (kind as "struct" | "enum"),
        generics: generics ? splitTopLevel(generics.slice(1, -1)) : [],
        fields: readFields(blockAt(text, match.index + whole.length - 1)),
      };
      definitions.set(name!, [...(definitions.get(name!) ?? []), definition]);
    }
  return definitions;
}

function readAliases(sources: Map<string, string>): Map<string, { type: string; file: string }> {
  const aliases = new Map<string, { type: string; file: string }>();
  for (const [file, text] of sources)
    for (const [, name, type] of text.matchAll(/pub type (\w+)\s*=\s*([^;]+);/g))
      aliases.set(`${moduleOf(file)}::${name}`, { type: oneLine(type!), file });
  return aliases;
}

function readConversions(sources: Map<string, string>): Map<string, string[]> {
  const conversions = new Map<string, string[]>();
  for (const text of sources.values())
    for (const match of text.matchAll(CONVERSION)) {
      const body = oneLine(blockAt(text, match.index + match[0].length - 1));
      const [from, to] = splitTopLevel(match[2]!).map(lastSegment);
      const stored = match[1]!.endsWith("StorePacking") ? from! : BUILT_IN.has(from!) ? to! : from!;
      conversions.set(
        stored,
        [...(conversions.get(stored) ?? []), `${to} ${body}${namedValues(sources, text, body)}`].sort(),
      );
    }
  return conversions;
}

function readPackings(sources: Map<string, string>): StorageLayout {
  const packings = new Map<string, Set<string>>();
  const add = (name: string, text: string) =>
    packings.set(`packed by ${name}`, (packings.get(`packed by ${name}`) ?? new Set()).add(text));
  for (const [file, text] of sources) {
    const free = withoutConversions(text);
    for (const match of free.matchAll(FUNCTION)) {
      const body = oneLine(blockAt(free, match.index + match[0].length - 1));
      const packing = packingOf(file, match[1]!, body);
      if (packing) add(match[1]!, `${packing}${namedValues(sources, text, packing)}`);
    }
    for (const [, name, value] of text.matchAll(PACKING_CONSTANT)) add(name!, oneLine(value!));
  }
  return Object.fromEntries([...packings].map(([name, texts]) => [name, [...texts].sort().join(" or ")]));
}

function packingOf(file: string, name: string, body: string): string {
  const powers = body.match(POWERS_OF_TWO) ?? [];
  if (PACKING_NAME.test(name)) return body;
  if (file.includes("/logic/")) return powers.join(" ");
  return powers.length > 0 || SCALE.test(body) ? body : "";
}

function withoutConversions(text: string): string {
  return [...text.matchAll(CONVERSION)].reduce(
    (rest, match) => rest.replace(blockAt(text, match.index + match[0].length - 1), ""),
    text,
  );
}

function namedValues(sources: Map<string, string>, own: string, body: string): string {
  const names = new Set(body.match(/(?<![A-Z]\w*::)\b[A-Z][A-Z0-9_]+\b/g) ?? []);
  return [...names]
    .sort()
    .map((name) => ` ${name}=${constantValue(sources, own, name)}`)
    .join("");
}

function constantValue(sources: Map<string, string>, own: string, name: string): string {
  const declared = new RegExp(`const ${name}: [^=]+=([^;]+);`);
  const beside = declared.exec(own)?.[1];
  if (beside !== undefined) return oneLine(beside);
  const elsewhere = [...sources.values()].flatMap((text) => declared.exec(text)?.[1] ?? []);
  if (elsewhere.length !== 1) throw new Error(`Packing constant ${name} has ${elsewhere.length} declarations`);
  return oneLine(elsewhere[0]!);
}

function storageRoots(sources: Map<string, string>): { file: string; fields: Field[] }[] {
  return [...sources].flatMap(([file, text]) =>
    [...text.matchAll(/#\[storage\]\s*(?:#\[[^\n]*\]\s*)*(?:pub )?struct Storage\s*\{/g)].map((match) => ({
      file,
      fields: readFields(blockAt(text, match.index + match[0].length - 1)),
    })),
  );
}

function readFields(block: string): Field[] {
  return splitTopLevel(block).map((part) => {
    const [, attributes, name, type] = /^((?:#\[[^\]]*\]\s*)*)(?:pub )?(\w+)(?:\s*:\s*(.+))?$/s.exec(part) ?? [];
    if (!name) throw new Error(`Unreadable storage field: ${part}`);
    return { name, type: oneLine(type ?? "").replaceAll(",>", ">"), inlined: INLINED_FIELD.test(attributes!) };
  });
}

function typeArguments(type: string): string[] {
  const opening = type.indexOf("<");
  return opening < 0 ? [] : splitTopLevel(type.slice(opening + 1, type.lastIndexOf(">")));
}

function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < text.length; index++) {
    if ("<([{".includes(text[index]!)) depth++;
    if (">)]}".includes(text[index]!)) depth--;
    if (text[index] === "," && depth === 0) {
      parts.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter((part) => part !== "");
}

function blockAt(text: string, opening: number): string {
  let depth = 0;
  for (let index = opening; index < text.length; index++) {
    if (text[index] === "{") depth++;
    if (text[index] === "}" && --depth === 0) return text.slice(opening + 1, index);
  }
  throw new Error("Unclosed block");
}
