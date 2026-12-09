import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { settledWithinVisibleTime } from "./visible-time-limit";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pageShown = () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", page);
  const turn = (hidden: boolean) => {
    page.hidden = hidden;
    page.dispatchEvent(new Event("visibilitychange"));
  };
  return { hide: () => turn(true), show: () => turn(false) };
};

it("ends with a scene's entry work, one already done included", async () => {
  pageShown();
  await settledWithinVisibleTime(Promise.resolve(), "The realm view's grid");
  expect(vi.getTimerCount()).toBe(0);
});

it("fails a scene's entry loudly once it has not ended after two minutes shown, never waiting on", async () => {
  pageShown();
  const failed = expect(settledWithinVisibleTime(new Promise<void>(() => {}), "The realm view's grid")).rejects.toThrow(
    "The realm view's grid did not end in 120000ms",
  );
  await vi.advanceTimersByTimeAsync(120_000);
  await failed;
  expect(vi.getTimerCount()).toBe(0);
});

it("counts only the time the page is shown", async () => {
  const page = pageShown();
  let ended = false;
  void settledWithinVisibleTime(new Promise<void>(() => {}), "The world map's critical pass").catch(
    () => (ended = true),
  );
  await vi.advanceTimersByTimeAsync(60_000);
  page.hide();
  await vi.advanceTimersByTimeAsync(600_000);
  expect(ended).toBe(false);
  page.show();
  await vi.advanceTimersByTimeAsync(59_999);
  expect(ended).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  expect(ended).toBe(true);
});
