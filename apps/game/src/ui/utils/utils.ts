import { divideByPrecision } from "@bibliothecadao/eternum";
import { getEntityIdFromKeys } from "@bibliothecadao/eternum";

export { getEntityIdFromKeys };

/**
 * A raw balance or amount, divided out exactly and never floored: an affordability check sees 28.2 wheat held against a
 * 28.15 cost as covered, and a fraction reaches the words module ("<1", "28.1 / 28.2"). Undefined when it is not known
 * here, which shows as "—", never as zero. A whole-number field floors its own maximum; a count of whole troops floors
 * where it is counted.
 */
export const knownAmount = (raw: bigint | number | undefined): number | undefined =>
  raw === undefined ? undefined : divideByPrecision(Number(raw), false);

export function displayAddress(string: string) {
  if (string === undefined) return "unknown";
  return string.substring(0, 6) + "..." + string.substring(string.length - 4);
}
