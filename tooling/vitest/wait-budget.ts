import { vi } from "vitest";

const WAIT_BUDGET_MS = 5_000;

const { waitFor, waitUntil } = vi;

vi.waitFor = (callback, options) => waitFor(callback, withinBudget(options));
vi.waitUntil = (callback, options) => waitUntil(callback, withinBudget(options));

function withinBudget<Options extends { readonly timeout?: number }>(options?: number | Options) {
  return typeof options === "number" ? options : { timeout: WAIT_BUDGET_MS, ...options };
}
