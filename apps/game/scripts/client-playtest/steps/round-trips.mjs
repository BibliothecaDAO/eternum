import { completed, failed } from "../evidence.mjs";
import { readUntilStill } from "../wait.mjs";

const ROUND_TRIPS = 5;
const SETTLE_MS = 20_000;
const MB = 1024 * 1024;
const MOST_GAINED = { heapMb: 10, gpuMb: 5 };

const HELD_BY_THE_RENDERERS = "window.__playtest.heldByTheRenderers()";

const inMb = (bytes) => Math.round((bytes / MB) * 10) / 10;

async function heldAtHome({ browser, devTools }) {
  const gpu = await readUntilStill(() => browser.read(HELD_BY_THE_RENDERERS), SETTLE_MS, { everyMs: 1_000 });
  browser.run(["eval", "window.__playtest.forget()"]);
  for (let pass = 0; pass < 2; pass += 1) await devTools.send("HeapProfiler.collectGarbage");
  const { metrics } = await devTools.send("Performance.getMetrics");
  const metric = (name) => metrics.find((entry) => entry.name === name).value;
  return {
    heapMb: inMb(metric("JSHeapUsedSize")),
    nodes: metric("Nodes"),
    listeners: metric("JSEventListeners"),
    gpuMb: inMb(gpu.bytes),
    textures: gpu.textures,
    geometries: gpu.geometries,
  };
}

export function keptBetweenTrips(held) {
  const [first, last] = [held[1], held.at(-1)];
  const gained = Object.fromEntries(
    Object.keys(MOST_GAINED).map((part) => [part, inMb((last[part] - first[part]) * MB)]),
  );
  const over = Object.keys(MOST_GAINED).filter((part) => gained[part] > MOST_GAINED[part]);
  if (over.length === 0) return completed({ gained, held });
  const grown = over.map((part) => `${part} grew by ${gained[part]} of the ${MOST_GAINED[part]} allowed`);
  return failed(`Home holds more after each match: ${grown.join(", ")}`, { gained, held });
}

export const roundTripsStep = (enter, leave) => ({
  name: "round-trips",
  watchMs: 0,
  async play(context) {
    await context.devTools.send("Performance.enable");
    const held = [await heldAtHome(context)];
    for (let trip = 0; trip < ROUND_TRIPS; trip += 1) {
      const { onMap } = await enter(context);
      if (!onMap) return { held, missing: `trip ${trip + 1} never reached the map` };
      const left = await leave(context);
      if (left.missing) return { held, missing: left.missing };
      held.push(await heldAtHome(context));
    }
    return { held };
  },
  verify({ played }) {
    if (played.missing) return failed(played.missing, played);
    return keptBetweenTrips(played.held);
  },
});
