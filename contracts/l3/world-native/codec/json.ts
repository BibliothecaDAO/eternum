import { CairoCustomEnum, CairoOption } from "starknet";

export interface DecodedRecord {
  [field: string]: unknown;
}

export const toJsonValue = (value: unknown): unknown => {
  if (typeof value === "bigint") return `0x${value.toString(16)}`;
  if (Array.isArray(value)) return value.map(toJsonValue);
  if (value instanceof CairoOption) return value.isSome() ? toJsonValue(value.unwrap()) : null;
  if (value instanceof CairoCustomEnum) {
    const variant = value.activeVariant();
    const payload = value.unwrap();
    const isUnit =
      payload === undefined ||
      (Array.isArray(payload) && payload.length === 0) ||
      (typeof payload === "object" && payload !== null && Object.keys(payload).length === 0);
    return isUnit ? variant : { [variant]: toJsonValue(payload) };
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, toJsonValue(entry)]));
  }
  return value;
};
