import { readFileSync } from "node:fs";
import { distribution, type Window } from "./figures";

interface Point {
  timeUnixNano: string;
  asInt?: string;
  asDouble?: number;
}

interface MetricsLine {
  resourceMetrics: {
    resource: { attributes: { key: string; value: { stringValue?: string } }[] };
    scopeMetrics: { metrics: { name: string; gauge?: { dataPoints: Point[] } }[] }[];
  }[];
}

const MEASURES = { "container.cpu.utilization": "cpuPercent", "container.memory.working_set": "memoryBytes" } as const;

export function boxLoad(lines: readonly string[], window: Window, names: Record<string, string>) {
  const readings: Record<string, Record<(typeof MEASURES)[keyof typeof MEASURES], number[]>> = {};
  for (const line of lines)
    for (const { resource, scopeMetrics } of (JSON.parse(line) as MetricsLine).resourceMetrics) {
      const id = resource.attributes.find(({ key }) => key === "container.id")?.value.stringValue;
      if (!id) continue;
      const container = names[id] ?? id.slice(0, 12);
      for (const { name, gauge } of scopeMetrics.flatMap(({ metrics }) => metrics))
        for (const point of (name in MEASURES && gauge?.dataPoints) || []) {
          const at = Number(point.timeUnixNano) / 1e6;
          if (at < window.from || at >= window.to) continue;
          const held = (readings[container] ??= { cpuPercent: [], memoryBytes: [] });
          held[MEASURES[name as keyof typeof MEASURES]].push(Number(point.asDouble ?? point.asInt));
        }
    }
  return Object.fromEntries(
    Object.entries(readings).map(([container, { cpuPercent, memoryBytes }]) => [
      container,
      { cpuPercent: distribution(cpuPercent), memoryBytes: distribution(memoryBytes) },
    ]),
  );
}

export const readLines = (path: string): string[] => readFileSync(path, "utf8").split("\n").filter(Boolean);
