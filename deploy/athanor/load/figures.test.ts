import { expect, test } from "bun:test";
import { boxLoad } from "./box";
import { catchUp, distribution, failsTooOften, figuresOf, playedOrFailed, windowsUntil } from "./figures";
import { pauseIn } from "./pause";
import type { Sample } from "./player";
import { reportOf } from "./report";
import { markUpTo, type Watched } from "./watch";

const window = { label: "all fight at once", from: 1_000, to: 11_000 };
const sample = (at: number, change: Partial<Sample>): Sample => ({
  player: 0,
  kind: "Explore",
  at,
  outcome: "applied",
  ...change,
});
const block = (number: number, atNode: number, atHerald: number, transactions = 1) => ({
  number,
  transactions,
  l2Gas: transactions * 1e9,
  atNode,
  atHerald,
});
const watched: Watched = {
  until: 21_000,
  blocks: [block(1, 1_000, 1_100), block(2, 2_000, 2_200, 5), block(3, 6_000, 9_000), block(4, 20_000, 20_000)],
  unreadable: [{ at: 7_000, source: "herald" }],
  deep: [],
};
const samples = [
  sample(1_500, { answeredMs: 100, shownMs: 900 }),
  sample(4_000, { answeredMs: 2_500, shownMs: 6_000 }),
  sample(8_000, { kind: "Battle", outcome: "refused", reason: "not enough stamina", answeredMs: 90, shownMs: 800 }),
  sample(12_000, { answeredMs: 9_000 }),
];

test("a distribution gives the middle, the slowest twentieth and the worst", () => {
  const values = Array.from({ length: 100 }, (_, index) => 100 - index);
  expect(distribution(values)).toEqual({ count: 100, p50: 50, p95: 95, max: 100 });
  expect(distribution([])).toBeNull();
});

test("a window counts only its own plays and blocks", () => {
  const figures = figuresOf(window, samples, watched);
  expect(figures.outcomes).toEqual({ applied: 2, refused: 1 });
  expect(figures.refusals).toEqual({ "Battle: not enough stamina": 1 });
  expect(figures.answeredMs).toEqual({ count: 3, p50: 100, p95: 2_500, max: 2_500 });
  expect(figures.playsPerBlock).toEqual({ count: 3, p50: 1, p95: 5, max: 5 });
  expect(figures.heraldDelayMs?.max).toBe(3_000);
  expect(figures.unreadable).toEqual({ herald: 1 });
});

test("a look skipped for an unknown owner is counted beside the plays, never as one", () => {
  const skipped = sample(5_000, { kind: "Plan", outcome: "skipped" });
  const figures = figuresOf(window, [...samples, skipped], watched);
  expect(figures).toEqual({ ...figuresOf(window, samples, watched), skips: 1 });
  expect(reportOf("fights", "small", [{ ...figures, inGame: { entered: 20, called: 20 } }])).toContain(
    "plays: 3, skipped for an unknown owner: 1",
  );
});

test("what broke is listed in the order it broke", () => {
  expect(figuresOf(window, samples, watched).brokeFirst).toEqual([
    { what: "blocks came over 3000 ms apart", afterSeconds: 1 },
    { what: "an answer took over 2000 ms", afterSeconds: 3 },
    { what: "a play took over 5000 ms to show", afterSeconds: 3 },
    { what: "Herald was over 2000 ms behind", afterSeconds: 5 },
  ]);
});

test("steady play ends once more than 2 of the last 20 plays fail", () => {
  const plays = (applied: number, failed: number) => [
    ...Array.from({ length: failed }, () => ({ outcome: "refused" as const })),
    ...Array.from({ length: applied }, () => ({ outcome: "applied" as const })),
  ];
  expect(failsTooOften(plays(0, 2))).toBe(false);
  expect(failsTooOften(plays(17, 3))).toBe(true);
  expect(failsTooOften(plays(18, 3))).toBe(false);
});

test("the Deep has caught up at the first reading within a tick", () => {
  const readings = [40, 12, 1, 0].map((ticksBehind, index) => ({ at: index * 1_000, ticksBehind, guards: 8 }));
  expect(catchUp(readings)).toEqual({ guards: 8, ticksBehindAtStart: 40, caughtUpAfterMs: 2_000 });
  expect(catchUp(readings.slice(0, 2))?.caughtUpAfterMs).toBeNull();
});

test("the box's samples are read by container within the window", () => {
  const line = (at: number, cpu: number) =>
    JSON.stringify({
      resourceMetrics: [
        {
          resource: { attributes: [{ key: "container.id", value: { stringValue: "a".repeat(64) } }] },
          scopeMetrics: [
            {
              metrics: [
                {
                  name: "container.cpu.utilization",
                  gauge: { dataPoints: [{ timeUnixNano: `${at}000000`, asDouble: cpu }] },
                },
                {
                  name: "container.memory.working_set",
                  gauge: { dataPoints: [{ timeUnixNano: `${at}000000`, asInt: "2097152" }] },
                },
                { name: "container.cpu.usage.total" },
              ],
            },
          ],
        },
      ],
    });
  const load = boxLoad([line(500, 900), line(2_000, 40), line(3_000, 60)], window, { ["a".repeat(64)]: "node" });
  expect(load.node?.cpuPercent).toEqual({ count: 2, p50: 40, p95: 60, max: 60 });
  expect(load.node?.memoryBytes?.max).toBe(2_097_152);
});

test("the report gives each figure's spread over the runs", () => {
  const slower = samples.map((each) => ({ ...each, answeredMs: each.answeredMs && each.answeredMs * 2 }));
  const text = reportOf("fights", "small", [
    { ...figuresOf(window, samples, watched), inGame: { entered: 20, called: 20 } },
    { ...figuresOf(window, slower, watched), inGame: { entered: 15, called: 20 } },
  ]);
  expect(text).toContain("## all fight at once (2 runs)");
  expect(text).toContain("answer: p50 100 to 200 ms, p95 2500 to 5000 ms, max 2500 to 5000 ms (6 readings)");
  expect(text).toContain("outcomes refused: 1 / 1");
  expect(text).toContain("players in the game: 20 of 20 / 15 of 20");
});

test("a stop ends a pause at once, however long it was", async () => {
  const stop = new AbortController();
  const paused = pauseIn(stop.signal)(3_600_000);
  stop.abort();
  await paused;
  await pauseIn(stop.signal)(3_600_000);
});

test("a full block is measured against the capacity the shard's chain file gives", () => {
  const capacity = 1e13;
  const holding = (l2Gas: number) =>
    figuresOf(window, [], { ...watched, blocks: [{ ...block(1, 2_000, 2_000), l2Gas }] }).brokeFirst;
  const full = { what: "a block was over 50% full", afterSeconds: 1 };
  expect(holding(capacity * 0.5)).not.toContainEqual(full);
  expect(holding(capacity * 0.51)).toContainEqual(full);
});

test("what broke first is the earliest, whichever thread saw it", () => {
  const byThread = [sample(9_000, { answeredMs: 2_600 }), sample(1_500, { answeredMs: 2_500 })];
  expect(figuresOf(window, byThread, { ...watched, blocks: [] }).brokeFirst).toContainEqual({
    what: "an answer took over 2000 ms",
    afterSeconds: 1,
  });
});

test("a Herald that never caught up is behind until the watch ended", () => {
  const { atHerald: _, ...frozen } = block(5, 10_000, 0);
  const figures = figuresOf(window, [], { ...watched, blocks: [frozen] });
  expect(figures.heraldDelayMs?.max).toBe(11_000);
  expect(figures.brokeFirst).toContainEqual({ what: "Herald was over 2000 ms behind", afterSeconds: 9 });
});

test("a chain that stops shows its silence up to the window's end", () => {
  const figures = figuresOf(window, [], { ...watched, blocks: [block(1, 2_000, 2_000)] });
  expect(figures.blockGapMs?.max).toBe(9_000);
  expect(figures.brokeFirst).toEqual([{ what: "blocks came over 3000 ms apart", afterSeconds: 1 }]);
});

test("a run that stops early is judged up to its stop alone", () => {
  const windows = [
    { label: "before", from: 1_000, to: 5_000 },
    { label: "after", from: 5_000, to: 9_000 },
  ];
  expect(windowsUntil(3_000, windows)).toEqual([{ label: "before", from: 1_000, to: 3_000 }]);
  expect(windowsUntil(20_000, windows)).toEqual(windows);
});

test("a Herald first heard after the node has passed every block up to its head", () => {
  const seen = new Map<number, number>();
  markUpTo(seen, 102, 100);
  markUpTo(seen, 103, 100);
  expect([...seen.keys()]).toEqual([100, 101, 102, 103]);
});

test("a run that fails is named in the report beside the runs that finished", async () => {
  const { failure, ...failed } = await playedOrFailed(() => Promise.reject(new Error("Herald answered 502")));
  expect(failure).toBe("Herald answered 502");
  const figures = [
    { ...figuresOf(window, samples, watched), inGame: { entered: 20, called: 20 } },
    { ...figuresOf(failed.windows[0]!, failed.samples, watched), inGame: failed },
  ];
  const text = reportOf("fights", "small", figures);
  expect(text).toContain("## all fight at once (1 runs)");
  expect(text).toContain("## a run that failed: Herald answered 502 (1 runs)");
});

test("two breaks in the same second keep the order they came in", () => {
  const slow = sample(4_400, { answeredMs: 2_500 });
  const silent = [block(1, 2_000, 2_000), block(2, 3_600, 3_600), block(3, 7_000, 7_000), block(4, 9_900, 9_900)];
  expect(figuresOf(window, [slow], { ...watched, blocks: silent }).brokeFirst).toEqual([
    { what: "blocks came over 3000 ms apart", afterSeconds: 3 },
    { what: "an answer took over 2000 ms", afterSeconds: 3 },
  ]);
});
