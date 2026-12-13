import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { dayAtIndex } from "./days";
import {
  deepAxialToTile,
  deepCenter,
  deepGate,
  deepGateRadius,
  deepGateTiles,
  deepLayout,
  deepMapRadius,
  deepMapTileCount,
  deepSiteCount,
  deepViewFor,
  isDeepTile,
  isOnDeepMap,
} from "./deep-geometry";
import { journeyDistance } from "./travel";

const rules = { ring_spacing: 6, growth: [12, 24], edge_rings: 1 };

it("matches the native slots, gates, edges and odd-row fit vectors", () => {
  const fields = readFileSync(
    new URL("../../../../contracts/l3/world-native/tests/fixtures/deep-map-sites.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(/\s+/)
    .map(BigInt);
  const prime = (1n << 251n) + 17n * (1n << 192n) + 1n;
  const next = () => {
    const value = fields.shift();
    if (value === undefined) throw new Error("Missing Deep geometry vector field");
    return Number(value > prime / 2n ? value - prime : value);
  };
  const tile = () => ({ col: next(), row: next() });
  const axial = () => [next(), next()] as const;
  const vector = (check: () => void) => Array.from({ length: next() }, check);
  expect([1, 2, 3].map((size) => deepGateRadius(rules, size))).toEqual([18, 24, 30]);
  expect([1, 2, 3].map((size) => deepMapRadius(rules, size))).toEqual([24, 30, 36]);
  expect([1, 2, 3].map((size) => deepMapTileCount(rules, size))).toEqual([1801, 2791, 3997]);
  const vectorSlotSizes: number[] = [];
  vector(() => {
    const index = next();
    const ring = next();
    next();
    next();
    const size = next();
    vectorSlotSizes.push(size);
    const offset = axial();
    for (const spacing of [100, 1024]) {
      const expected = tile();
      expect(deepAxialToTile(spacing, offset)).toEqual(expected);
      expect(deepLayout(spacing, rules, size)[index]).toEqual({ ...expected, ring });
      if (size > 1) expect(deepLayout(spacing, rules, size - 1)[index]).toBeUndefined();
    }
  });
  for (const size of [1, 2, 3]) {
    const vectorCount = vectorSlotSizes.filter((slotSize) => slotSize <= size).length;
    expect(deepSiteCount(size)).toBe(vectorCount);
    for (const spacing of [100, 1024]) expect(deepLayout(spacing, rules, size).length).toBe(vectorCount);
  }
  vector(() => {
    const size = next();
    const point = next();
    for (const spacing of [100, 1024]) {
      const expected = tile();
      expect(deepGate(spacing, rules, size, point)).toEqual(expected);
      const center = deepCenter(spacing);
      expect(journeyDistance({ x: center.col, y: center.row }, { x: expected.col, y: expected.row })).toBe(
        deepGateRadius(rules, size),
      );
    }
  });
  vector(() => {
    const size = next();
    const spacing = next();
    const offset = axial();
    const expected = tile();
    const distance = next();
    expect(deepAxialToTile(spacing, offset)).toEqual(expected);
    expect(isOnDeepMap(spacing, rules, size, { ...expected, alt: false })).toBe(Boolean(next()));
    expect(isDeepTile(spacing, rules, { ...expected, alt: false })).toBe(distance <= 36);
  });
  vector(() => {
    const spacing = next();
    const offset = axial();
    const expected = tile();
    const alt = Boolean(next());
    expect(deepAxialToTile(spacing, offset)).toEqual(expected);
    expect(isOnDeepMap(spacing, rules, 3, { ...expected, alt })).toBe(Boolean(next()));
    expect(isDeepTile(spacing, rules, { ...expected, alt })).toBe(Boolean(next()));
  });
  expect(fields).toEqual([]);
});

it("opens on today's assigned gate, or the Heart when the day or home is absent", () => {
  const start = 100;
  const seconds = 200;
  const day = { size: 1, points: [2, 0, 3, 1] };
  const store = {
    get: (model: string, key: { day?: bigint; home?: bigint }) => {
      switch (model) {
        case "DeepRules":
          return rules;
        case "DeepDay":
          return key.day === 0n ? day : undefined;
        case "HomeAspect":
          return key.home ? { aspect: Number(key.home) } : undefined;
        case "SliceRules":
          return { day_unit_seconds: seconds };
        case "SettlementRules":
          return { spacing: 1024 };
        case "GameRegistry":
          return { start_main_at: BigInt(start), end_at: 10_000n, scheduled_end_at: 10_000n, seed: 1n };
      }
    },
  };
  const gates = deepGateTiles(rules, day, 1024);
  expect(gates.map(({ aspect, point }) => [aspect, point])).toEqual([
    [1, 2],
    [2, 0],
    [3, 3],
    [4, 1],
  ]);
  for (const { aspect, col, row } of gates) {
    expect(deepViewFor(store as never, 7, BigInt(aspect), 1024, start)).toEqual({ col, row });
  }
  expect(
    deepViewFor(
      store as never,
      7,
      1n,
      1024,
      dayAtIndex({ startMainAt: start, endAt: 10_000, scheduledEndAt: 10_000, seed: 1n, dayUnitSeconds: seconds }, 0)
        .end,
    ),
  ).toEqual(deepCenter(1024));
  expect(deepViewFor(store as never, 7, null, 1024, start)).toEqual(deepCenter(1024));
});
