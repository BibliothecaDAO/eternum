import { setTimeout as nodeSetTimeout } from "node:timers";

if ("jsdom" in globalThis && globalThis.setTimeout === nodeSetTimeout)
  throw new Error(
    "This file has a page but Node's own timers, which go on after the page is gone and fail the whole run. " +
      "A page's timers end with it only in the vmThreads pool: list the file in PAGE_TEST_FILES (vitest.config.ts), or name jsdom in its first line.",
  );
