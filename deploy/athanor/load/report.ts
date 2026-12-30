import type { BoxLoad, Distribution, Figures } from "./figures";

type Measured = Figures & { inGame: { entered: number; called: number }; box?: BoxLoad };

const SCALES = { ms: [1, "ms"], count: [1, ""], gas: [1e6, "mn"], bytes: [2 ** 20, "MiB"], percent: [1, "%"] } as const;
type Unit = keyof typeof SCALES;

export function reportOf(scenario: string, setting: string, figures: readonly Measured[]): string {
  const labels = [...new Set(figures.map(({ label }) => label))];
  return [
    `# ${scenario}`,
    setting,
    ...labels.flatMap((label) => {
      const runs = figures.filter((run) => run.label === label);
      return ["", `## ${label} (${runs.length} runs)`, ...rowsOf(runs)];
    }),
    "",
  ].join("\n");
}

function rowsOf(runs: readonly Measured[]): string[] {
  const row = (name: string, unit: Unit, read: (run: Measured) => Distribution | null | undefined) =>
    spreadRow(name, unit, runs.map(read));
  const containers = [...new Set(runs.flatMap(({ box }) => Object.keys(box ?? {})))].sort();
  return [
    `players in the game: ${runs.map(({ inGame }) => `${inGame.entered} of ${inGame.called}`).join(" / ")}`,
    `plays: ${runs.map(({ plays, skips }) => `${plays}, skipped for an unknown owner: ${skips}`).join(" / ")}`,
    row("answer", "ms", (run) => run.answeredMs),
    row("shown in the game", "ms", (run) => run.shownMs),
    ...namesIn(runs, "byKind").map((kind) => row(`  ${kind}`, "ms", (run) => run.byKind[kind])),
    row("plays a block", "count", (run) => run.playsPerBlock),
    row("gas a block", "gas", (run) => run.gasPerBlock),
    row("between blocks", "ms", (run) => run.blockGapMs),
    row("Herald behind the node", "ms", (run) => run.heraldDelayMs),
    ...containers.flatMap((name) => [
      row(`${name} CPU`, "percent", (run) => run.box?.[name]?.cpuPercent),
      row(`${name} memory`, "bytes", (run) => run.box?.[name]?.memoryBytes),
    ]),
    ...(["outcomes", "refusals", "unreadable"] as const).flatMap((field) =>
      namesIn(runs, field).map((name) => `${field} ${name}: ${runs.map((run) => run[field][name] ?? 0).join(" / ")}`),
    ),
    ...runs.flatMap(({ deep }, run) =>
      deep
        ? [
            `run ${run + 1} the Deep: ${deep.guards} guards, ${deep.ticksBehindAtStart} ticks behind, ` +
              (deep.caughtUpAfterMs === null ? "never caught up" : `caught up after ${deep.caughtUpAfterMs} ms`),
          ]
        : [],
    ),
    ...runs.map(
      ({ brokeFirst }, run) =>
        `run ${run + 1} broke: ${brokeFirst.map(({ what, afterSeconds }) => `${what} (${afterSeconds} s in)`).join("; ") || "nothing"}`,
    ),
  ].filter((line) => line !== null);
}

const namesIn = (runs: readonly Measured[], field: "byKind" | "outcomes" | "refusals" | "unreadable"): string[] => [
  ...new Set(runs.flatMap((run) => Object.keys(run[field]))),
];

function spreadRow(name: string, unit: Unit, runs: readonly (Distribution | null | undefined)[]): string | null {
  const known = runs.filter((run) => run !== null && run !== undefined);
  if (known.length === 0) return null;
  const spread = (figure: "p50" | "p95" | "max") => {
    const values = known.map((run) => run[figure] / SCALES[unit][0]);
    const [low, high] = [Math.round(Math.min(...values)), Math.round(Math.max(...values))];
    return `${figure} ${low === high ? low : `${low} to ${high}`}${SCALES[unit][1] && ` ${SCALES[unit][1]}`}`;
  };
  const readings = known.reduce((total, { count }) => total + count, 0);
  return `${name}: ${spread("p50")}, ${spread("p95")}, ${spread("max")} (${readings} readings)`;
}
