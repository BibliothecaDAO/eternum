// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

// Documented load-sensitive file (see instanced-model.material-semantics):
// full-suite contention pushes setup past the default 5s on green code.
vi.setConfig({ testTimeout: 30_000 });

const stubBrowserPreloadGlobals = () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      json: async () => ({}),
      ok: true,
    })),
  );

  Object.defineProperty(navigator, "getBattery", {
    configurable: true,
    value: vi.fn(async () => ({ charging: true })),
  });
};

beforeEach(() => {
  vi.restoreAllMocks();
  stubBrowserPreloadGlobals();
});

describe("createPlayRouteEntryLoader", () => {
  it("schedules entry priming before loading the route module and does both once per page", async () => {
    const { createPlayRouteEntryLoader } = await import("./game-entry-preload");
    const callOrder: string[] = [];
    const routeModule = { route: "game" };
    const preloadGameRouteModule = vi.fn(async () => {
      callOrder.push("load-route");
      return routeModule;
    });
    const loader = createPlayRouteEntryLoader({
      markPrefetchScheduled: () => callOrder.push("mark-prefetch"),
      preloadGameRouteModule,
      primeEntry: () => callOrder.push("prime-entry"),
    });

    const firstLoad = loader();
    const secondLoad = loader();

    expect(callOrder).toEqual(["mark-prefetch", "prime-entry", "load-route"]);
    expect(secondLoad).toBe(firstLoad);
    expect(preloadGameRouteModule).toHaveBeenCalledTimes(1);
    await expect(firstLoad).resolves.toBe(routeModule);
  });

  it("starts entry priming before slow or failed account restoration can run", async () => {
    const { createPlayRouteEntryLoader } = await import("./game-entry-preload");
    const callOrder: string[] = [];
    const accountFailure = new Error("account restore failed");
    let rejectAccountRestoration: (error: Error) => void = () => {};
    const accountRestoration = new Promise<void>((_resolve, reject) => {
      rejectAccountRestoration = reject;
    });
    const restoreAccount = vi.fn(() => {
      callOrder.push("restore-account");
      return accountRestoration;
    });
    const loader = createPlayRouteEntryLoader({
      markPrefetchScheduled: () => callOrder.push("mark-prefetch"),
      preloadGameRouteModule: async () => ({ restoreAccount }),
      primeEntry: () => callOrder.push("prime-entry"),
    });

    const routeModule = await loader();
    expect(callOrder).toEqual(["mark-prefetch", "prime-entry"]);

    const restoration = routeModule.restoreAccount();
    expect(callOrder).toEqual(["mark-prefetch", "prime-entry", "restore-account"]);
    expect(callOrder.indexOf("prime-entry")).toBeLessThan(callOrder.indexOf("restore-account"));

    rejectAccountRestoration(accountFailure);
    await expect(restoration).rejects.toBe(accountFailure);
  });

  it("swallows a rejected renderer module preload without emitting an unhandled rejection", async () => {
    const { createWebGpuRendererModulePrimer } = await import("./game-entry-preload");
    const rejections: unknown[] = [];
    const onRejection = (reason: unknown) => {
      rejections.push(reason);
    };
    process.on("unhandledRejection", onRejection);
    try {
      const preload = vi.fn(async () => {
        throw new Error("chunk fetch timed out");
      });
      const prime = createWebGpuRendererModulePrimer({ preloadWebGpuRendererModules: preload });
      prime();
      await vi.waitFor(() => expect(preload).toHaveBeenCalledTimes(1));
      await Promise.allSettled(preload.mock.results.map(({ value }) => value));
      expect(rejections).toEqual([]);
    } finally {
      process.off("unhandledRejection", onRejection);
    }
  });
});
