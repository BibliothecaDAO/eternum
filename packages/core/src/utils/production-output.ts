export interface RateWindow {
  rate: bigint;
  start: number;
  end: number;
}

export function productionOutput(
  production: { last_settled_at: number; production_rate: bigint },
  timestamp: number,
  windows: readonly RateWindow[],
): bigint {
  const since = production.last_settled_at;
  if (!Number.isSafeInteger(since) || !Number.isSafeInteger(timestamp)) throw new Error("Invalid production clock");
  let amount = BigInt(Math.max(0, timestamp - since)) * production.production_rate;
  let previousEnd = Number.NEGATIVE_INFINITY;
  for (const { rate, start, end } of windows) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start || start < previousEnd)
      throw new Error("Invalid production windows");
    previousEnd = end;
    const seconds = Math.max(0, Math.min(timestamp, end) - Math.max(since, start));
    amount += BigInt(seconds) * (rate - production.production_rate);
  }
  return amount;
}
