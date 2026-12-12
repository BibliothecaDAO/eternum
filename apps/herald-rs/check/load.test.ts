import { expect, test } from "bun:test";
import { judgeScenario } from "./load";

const within = { faults: [], overBudget: [] };
const over = (budget: string) => ({ faults: [], overBudget: [budget] });

const judge = (...runs: { faults: string[]; overBudget: string[] }[]) =>
  judgeScenario("10 games", async (attempt) => runs[attempt - 1]!);

test("a scenario within its budget runs once", async () => {
  expect(await judge(within)).toEqual({ differences: [], repeated: [] });
});

test("a scenario over its budget that comes back within it passes and names the runs that did not", async () => {
  expect(await judge(over("routeP99Ms 712 over its budget 500"), within)).toEqual({
    differences: [],
    repeated: ["load 10 games passed on run 2: run 1 routeP99Ms 712 over its budget 500"],
  });
});

test("a scenario over its budget three times fails with each run's figure", async () => {
  expect(await judge(over("a"), over("b"), over("c"))).toEqual({
    differences: ["load 10 games: over budget in each of 3 runs: run 1 a; run 2 b; run 3 c"],
    repeated: [],
  });
});

test("a head that never reached a client fails at once", async () => {
  expect(await judge({ faults: ["1 heads never reached a client"], overBudget: ["a"] }, within)).toEqual({
    differences: ["load 10 games: 1 heads never reached a client", "load 10 games: run 1 a"],
    repeated: [],
  });
});
