export const WATCH_LINES = {
  slowAnswerMs: 200,
  slowDiffMs: 200,
  digestWindowMs: 60_000,
  samplesPerWindow: 2_048,
  events: {
    httpSlow: "herald_http_slow",
    diffSlow: "herald_diff_slow",
    digest: "herald_diff_latency_digest",
  },
  httpSlowFields: ["event", "path", "query", "status", "durationMs", "userAgent", "caller"],
  headSplitFields: ["foldMs", "publishMs", "overlayMs", "ioMs", "loopMs"],
} as const;

export type HttpSlowLine = Record<(typeof WATCH_LINES.httpSlowFields)[number], unknown>;
export type HeadSplit = Record<(typeof WATCH_LINES.headSplitFields)[number], number>;
