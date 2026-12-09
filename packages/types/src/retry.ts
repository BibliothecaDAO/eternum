export const backoff = (failures: number, first: number, max: number): number => Math.min(first * 2 ** failures, max);
