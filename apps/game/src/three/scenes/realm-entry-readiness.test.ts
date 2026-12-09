import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { enterRealmView } from "./realm-entry-readiness";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const enterRealm = (presentation: Promise<void>, entered = true) => {
  const announced: string[] = [];
  const entering = enterRealmView({
    presentation,
    isEntered: () => entered,
    markRealmReady: () => announced.push("realm ready"),
  });
  return { announced, entering };
};

it("announces the realm ready once its grid is presented, a realm already presented included", async () => {
  const { announced, entering } = enterRealm(Promise.resolve());
  await entering;
  expect(announced).toEqual(["realm ready"]);
});

it("announces nothing for a realm the player left before its grid was presented", async () => {
  const { announced, entering } = enterRealm(Promise.resolve(), false);
  await entering;
  expect(announced).toEqual([]);
});

it("fails the realm view loudly when its grid is not presented after two minutes shown, never waiting on", async () => {
  const { announced, entering } = enterRealm(new Promise<void>(() => {}));
  const failed = expect(entering).rejects.toThrow("The realm view's grid did not end in 120000ms");
  await vi.advanceTimersByTimeAsync(120_000);
  await failed;
  expect(announced).toEqual([]);
});
