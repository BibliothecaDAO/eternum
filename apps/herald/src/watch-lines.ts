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
  diffKinds: ["preconfirmed", "confirmed"],
  httpSlowFields: ["event", "path", "query", "status", "durationMs", "userAgent", "caller"],
  diffSlowFields: ["durationMs", "event", "kind"],
  headSplitFields: ["foldMs", "publishMs", "overlayMs", "ioMs", "loopMs"],
  digestFields: ["count", "event", "kind", "windowMs", "invariantViolations", "maxMs", "p50Ms", "p95Ms"],
} as const;

export type DiffKind = (typeof WATCH_LINES.diffKinds)[number];
export type HttpSlowLine = Record<(typeof WATCH_LINES.httpSlowFields)[number], unknown>;
export type DiffSlowLine = Record<(typeof WATCH_LINES.diffSlowFields)[number], unknown>;
export type HeadSplit = Record<(typeof WATCH_LINES.headSplitFields)[number], number>;
export type DigestLine = Record<(typeof WATCH_LINES.digestFields)[number], unknown>;
