import { resources } from "./resources";

export const findResourceById = (value: number) => {
  return resources.find((e) => e.id === value);
};

export const RESOURCE_PRECISION = 1_000_000_000;
export const RESOURCE_PRECISION_BIGINT = BigInt(RESOURCE_PRECISION);
export const VICTORY_POINTS_MULTIPLIER = 1_000_000;
