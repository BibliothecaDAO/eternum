import { readFileSync } from "node:fs";
import type { Sample } from "./player";
import type { Block, DeepReading, Watched } from "./watch";

export interface Window {
  label: string;
  from: number;
  to: number;
}

export interface Distribution {
  count: number;
  p50: number;
  p95: number;
  max: number;
}

const chainConfig = Bun.YAML.parse(readFileSync(new URL("../chain-config.yaml", import.meta.url), "utf8")) as {
  bouncer_config: { block_max_capacity: { receipt_l2_gas: number } };
};
const BLOCK_L2_GAS = chainConfig.bouncer_config.block_max_capacity.receipt_l2_gas;

export const UNANSWERED_AFTER_MS = 60_000;

const LIMITS = { answeredMs: 2_000, shownMs: 5_000, blockGapMs: 3_000, heraldDelayMs: 2_000, gasShare: 0.5 };

const FAILURES_WATCHED = 20;
const FAILURES_ALLOWED = 2;

export const failsTooOften = (samples: readonly Pick<Sample, "outcome">[]): boolean =>
  samples.slice(-FAILURES_WATCHED).filter(({ outcome }) => outcome !== "applied").length > FAILURES_ALLOWED;

export function distribution(values: readonly number[]): Distribution | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((left, right) => left - right);
  const at = (share: number) => sorted[Math.max(0, Math.ceil(share * sorted.length) - 1)]!;
  return { count: sorted.length, p50: at(0.5), p95: at(0.95), max: sorted.at(-1)! };
}

const present = (values: (number | undefined)[]): number[] => values.filter((value) => value !== undefined);

export interface Played {
  windows: Window[];
  samples: Sample[];
  entered: number;
  called: number;
}

export async function playedOrFailed(play: () => Promise<Played>): Promise<Played & { failure?: string }> {
  const from = Date.now();
  try {
    return await play();
  } catch (error) {
    const failure = (error as Error).message;
    return {
      windows: [{ label: `a run that failed: ${failure}`, from, to: Date.now() + 1 }],
      samples: [],
      entered: 0,
      called: 0,
      failure,
    };
  }
}

export const windowsUntil = (until: number, windows: readonly Window[]): Window[] =>
  windows.filter(({ from }) => from < until).map((window) => ({ ...window, to: Math.min(window.to, until) }));

export const playsAndSkips = (samples: readonly Sample[]) => {
  const plays = samples.filter(({ outcome }) => outcome !== "skipped");
  return { plays, skips: samples.length - plays.length };
};

export function figuresOf(window: Window, samples: readonly Sample[], watched: Watched) {
  const within = (at: number) => at >= window.from && at < window.to;
  const { plays, skips } = playsAndSkips(samples.filter(({ at }) => within(at)));
  const sent = plays.sort((left, right) => left.at - right.at);
  const behind = heraldDelayUntil(watched.until);
  const blocks = watched.blocks.filter(({ atNode }) => within(atNode));
  return {
    ...window,
    plays: plays.length,
    skips,
    outcomes: tally(sent, ({ outcome }) => outcome),
    refusals: tally(
      sent.filter(({ outcome }) => outcome !== "applied"),
      ({ kind, reason }) => `${kind}: ${reason ?? "no answer"}`,
    ),
    answeredMs: distribution(present(sent.map(({ answeredMs }) => answeredMs))),
    shownMs: distribution(present(sent.map(({ shownMs }) => shownMs))),
    byKind: Object.fromEntries(
      Object.keys(tally(sent, ({ kind }) => kind)).map((kind) => [
        kind,
        distribution(present(sent.filter((sample) => sample.kind === kind).map(({ shownMs }) => shownMs))),
      ]),
    ),
    playsPerBlock: distribution(present(blocks.map(({ transactions }) => transactions))),
    gasPerBlock: distribution(present(blocks.map(({ l2Gas }) => l2Gas))),
    blockGapMs: distribution(gaps(window, blocks).map(({ gap }) => gap)),
    heraldDelayMs: distribution(blocks.map(behind)),
    unreadable: tally(
      watched.unreadable.filter(({ at }) => within(at)),
      ({ source }) => source,
    ),
    deep: catchUp(watched.deep.filter(({ at }) => within(at))),
    brokeFirst: firstBreaks(window, sent, blocks, behind),
  };
}

export type Figures = ReturnType<typeof figuresOf>;

function tally<Item>(items: readonly Item[], key: (item: Item) => string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return Object.fromEntries(Object.entries(counts).sort(([, left], [, right]) => right - left));
}

const heraldDelayUntil =
  (until: number) =>
  ({ atNode, atHerald }: Block): number =>
    Math.max(0, (atHerald ?? until) - atNode);

const gaps = ({ from, to }: Window, blocks: readonly Block[]) => {
  const seen = [from, ...blocks.map(({ atNode }) => atNode), to];
  return seen.slice(1).map((next, index) => ({ at: seen[index]!, gap: next - seen[index]! }));
};

export function catchUp(readings: readonly DeepReading[]) {
  const first = readings[0];
  if (!first) return null;
  const caught = readings.find(({ ticksBehind }) => ticksBehind <= 1);
  return {
    guards: first.guards,
    ticksBehindAtStart: first.ticksBehind,
    caughtUpAfterMs: caught ? caught.at - first.at : null,
  };
}

function firstBreaks(
  window: Window,
  samples: readonly Sample[],
  blocks: readonly Block[],
  behind: (block: Block) => number,
) {
  const candidates: [string, number | undefined][] = [
    [
      `an answer took over ${LIMITS.answeredMs} ms`,
      samples.find(({ answeredMs }) => (answeredMs ?? 0) > LIMITS.answeredMs)?.at,
    ],
    [
      `a play took over ${LIMITS.shownMs} ms to show`,
      samples.find(({ shownMs }) => (shownMs ?? 0) > LIMITS.shownMs)?.at,
    ],
    ["a play was not taken", samples.find(({ outcome, kind }) => outcome === "unsent" && kind !== "Plan")?.at],
    [
      `a play had no answer in ${UNANSWERED_AFTER_MS / 1_000} s`,
      samples.find(({ outcome }) => outcome === "unanswered")?.at,
    ],
    [
      `blocks came over ${LIMITS.blockGapMs} ms apart`,
      gaps(window, blocks).find(({ gap }) => gap > LIMITS.blockGapMs)?.at,
    ],
    [
      `Herald was over ${LIMITS.heraldDelayMs} ms behind`,
      blocks.find((block) => behind(block) > LIMITS.heraldDelayMs)?.atNode,
    ],
    [
      `a block was over ${LIMITS.gasShare * 100}% full`,
      blocks.find(({ l2Gas }) => (l2Gas ?? 0) > BLOCK_L2_GAS * LIMITS.gasShare)?.atNode,
    ],
  ];
  return candidates
    .flatMap(([what, at]) => (at === undefined ? [] : [{ what, at }]))
    .sort((left, right) => left.at - right.at)
    .map(({ what, at }) => ({ what, afterSeconds: Math.round((at - window.from) / 1_000) }));
}

export type BoxLoad = Record<string, { cpuPercent: Distribution | null; memoryBytes: Distribution | null }>;
