import { readFileSync } from "node:fs";

const RESOURCES = ["memory", "io", "cpu"] as const;

type Share = { some: number; full: number };
export type Pressure = Record<(typeof RESOURCES)[number], Share>;

function stalledMicros(resource: string): Share {
  const text = readFileSync(`/proc/pressure/${resource}`, "utf8");
  const total = (line: keyof Share) => Number(new RegExp(`^${line} .*total=(\\d+)`, "m").exec(text)![1]);
  return { some: total("some"), full: total("full") };
}

const stalledNow = () => RESOURCES.map((resource) => [resource, stalledMicros(resource)] as const);

export function measurePressure(): () => Pressure {
  const [started, before] = [performance.now(), new Map(stalledNow())];
  return () => {
    const share = (micros: number) => Number((micros / 10 / (performance.now() - started)).toFixed(1));
    return Object.fromEntries(
      stalledNow().map(([resource, { some, full }]) => [
        resource,
        { some: share(some - before.get(resource)!.some), full: share(full - before.get(resource)!.full) },
      ]),
    ) as Pressure;
  };
}

const BUSY_STALLED_PERCENT = { memory: 2, cpu: 10 };

export const isBusy = (pressure: Pressure) =>
  pressure.memory.some > BUSY_STALLED_PERCENT.memory || pressure.cpu.some > BUSY_STALLED_PERCENT.cpu;

export const pressureText = (pressure: Pressure) =>
  RESOURCES.map((resource) => `${resource} ${pressure[resource].some}% or ${pressure[resource].full}%`).join(", ");
