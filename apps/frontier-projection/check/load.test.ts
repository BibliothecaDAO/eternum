import { expect, test } from "bun:test";
import { checkExitCode, judgeScenario, type LoadAttempt } from "./load";

const within = { faults: [], slow: [], busy: false, waited: "memory 0.3%" };
const over = (budget: string) => ({ faults: [], slow: [budget], busy: false, waited: "memory 0.3%" });
const overWhileBusy = (budget: string) => ({ ...over(budget), busy: true, waited: "memory 2.9%" });

const judge = (...runs: LoadAttempt[]) => judgeScenario("10 games", async (attempt) => runs[attempt - 1]!);

test("a scenario within its budget runs once, on a busy machine too", async () => {
  expect(await judge(within)).toEqual({ differences: [], repeated: [], unjudged: [] });
  expect(await judge({ ...within, busy: true })).toEqual({ differences: [], repeated: [], unjudged: [] });
});

test("a scenario over its budget that comes back within it passes and names the runs that did not", async () => {
  expect(await judge(over("routeP99Ms 712 over its budget 500"), within)).toEqual({
    differences: [],
    repeated: [
      "load 10 games passed on run 2: run 1 routeP99Ms 712 over its budget 500 on a calm machine (waits: memory 0.3%)",
    ],
    unjudged: [],
  });
});

test("a scenario over its budget three times on a calm machine fails with each run's figure", async () => {
  expect(await judge(over("a"), over("b"), over("c"))).toEqual({
    differences: [
      "load 10 games: over budget in each of 3 runs: run 1 a on a calm machine (waits: memory 0.3%); run 2 b on a calm machine (waits: memory 0.3%); run 3 c on a calm machine (waits: memory 0.3%)",
    ],
    repeated: [],
    unjudged: [],
  });
});

test("a scenario over its budget three times is not judged when the machine was busy in one of them", async () => {
  expect(await judge(over("a"), overWhileBusy("b"), over("c"))).toEqual({
    differences: [],
    repeated: [],
    unjudged: [
      "load 10 games: machine too busy to judge: run 1 a on a calm machine (waits: memory 0.3%); run 2 b on a busy machine (waits: memory 2.9%); run 3 c on a calm machine (waits: memory 0.3%)",
    ],
  });
});

test("a head that never reached a client fails at once, on a busy machine too", async () => {
  expect(
    await judge({ faults: ["1 heads never reached a client"], slow: ["a"], busy: true, waited: "memory 2.9%" }, within),
  ).toEqual({
    differences: [
      "load 10 games: 1 heads never reached a client",
      "load 10 games: run 1 a on a busy machine (waits: memory 2.9%)",
    ],
    repeated: [],
    unjudged: [],
  });
});

test("a check whose every failure is a machine too busy to judge could not run, and any other failure fails it", async () => {
  const busy = await judge(over("a"), overWhileBusy("b"), over("c"));
  const slow = await judge(over("a"), over("b"), over("c"));
  expect(checkExitCode([], [])).toBe(0);
  expect(checkExitCode(busy.differences, busy.unjudged)).toBe(137);
  expect(checkExitCode(slow.differences, busy.unjudged)).toBe(1);
});
