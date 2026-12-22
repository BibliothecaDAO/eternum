import { describe, expect, it, vi } from "vitest";

const { bootstrapRendererStartupRuntime } = await import("./renderer-startup-runtime");

describe("bootstrapRendererStartupRuntime", () => {
  it("runs startup steps in order", () => {
    const calls: string[] = [];

    bootstrapRendererStartupRuntime({
      animate: () => calls.push("animate"),
      attachInteractionRuntime: () => calls.push("attachInteraction"),
      initializeHudScene: () => calls.push("initializeHud"),
      initialSceneName: "map" as never,
      isDestroyed: false,
      prepareScenes: (sceneName) => calls.push(`prepareScenes:${sceneName}`),
      syncRouteFromLocation: () => calls.push("syncRoute"),
    });

    expect(calls).toEqual(["attachInteraction", "initializeHud", "prepareScenes:map", "syncRoute", "animate"]);
  });

  it("passes the route-selected initial scene into scene preparation", () => {
    const prepareScenes = vi.fn();

    bootstrapRendererStartupRuntime({
      animate: vi.fn(),
      attachInteractionRuntime: vi.fn(),
      initializeHudScene: vi.fn(),
      initialSceneName: "hex" as never,
      isDestroyed: false,
      prepareScenes,
      syncRouteFromLocation: vi.fn(),
    });

    expect(prepareScenes).toHaveBeenCalledWith("hex");
  });

  it("skips startup work entirely when destruction wins the race, and does it all otherwise", () => {
    const attachInteractionRuntime = vi.fn();
    const startUp = (isDestroyed: boolean) =>
      bootstrapRendererStartupRuntime({
        animate: vi.fn(),
        attachInteractionRuntime,
        initializeHudScene: vi.fn(),
        initialSceneName: "map" as never,
        isDestroyed,
        prepareScenes: vi.fn(),
        syncRouteFromLocation: vi.fn(),
      });

    startUp(true);
    expect(attachInteractionRuntime).not.toHaveBeenCalled();
    startUp(false);
    expect(attachInteractionRuntime).toHaveBeenCalledOnce();
  });
});
