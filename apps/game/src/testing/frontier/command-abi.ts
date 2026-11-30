export type AbiItem = {
  type: string;
  name: string;
  members?: { name: string; type: string }[];
  variants?: { name: string; type: string; wireId?: number }[];
};

type DecodedValue = bigint | undefined | { kind: string; value: DecodedValue } | { [member: string]: DecodedValue };

const COMMAND = "world_native::commands::Command";

const variantOf = (item: AbiItem, id: number) => {
  const variants = item.variants ?? [];
  return variants.some(({ wireId }) => wireId !== undefined)
    ? variants.find(({ wireId }) => wireId === id)
    : variants[id];
};

const decodeAt = (
  abi: readonly AbiItem[],
  type: string,
  span: readonly bigint[],
  at: number,
): [DecodedValue, number] => {
  if (type === "()") return [undefined, at];
  const item = abi.find((entry) => entry.name === type);
  if (!item) return [span[at], at + 1];
  if (item.type === "enum") {
    const variant = variantOf(item, Number(span[at]));
    if (!variant) throw new Error(`The lab cannot read variant ${span[at]} of ${type}`);
    const [value, next] = decodeAt(abi, variant.type, span, at + 1);
    return [{ kind: variant.name, value }, next];
  }
  const struct: Record<string, DecodedValue> = {};
  let next = at;
  for (const member of item.members ?? []) [struct[member.name], next] = decodeAt(abi, member.type, span, next);
  return [struct, next];
};

export const readCommandSpan = (abi: readonly AbiItem[], span: readonly string[]) => {
  const commands = abi.find((item) => item.type === "enum" && item.name === COMMAND)!;
  const variant = variantOf(commands, Number(span[0]));
  if (!variant) throw new Error(`The lab cannot read command ${span[0]}`);
  const members = abi.find((item) => item.name === variant.type)?.members ?? [];
  const fields =
    members.length === span.length - 1
      ? Object.fromEntries(members.map((member, index) => [member.name, BigInt(span[index + 1]).toString()]))
      : {};
  return { kind: variant.name, fields };
};

export const decodeCommandValue = (abi: readonly AbiItem[], span: readonly string[]): DecodedValue =>
  decodeAt(abi, COMMAND, span.map(BigInt), 0)[0];
