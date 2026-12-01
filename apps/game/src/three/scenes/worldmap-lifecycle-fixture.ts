import { resolveUrlChangedListenerLifecycle } from "./worldmap-lifecycle-policy";
import { installWorldmapDebugHooks, uninstallWorldmapDebugHooks } from "./worldmap-debug-hooks";
import { destroyWorldmapOwnedManagers } from "./worldmap-ownership-lifecycle";

interface ListenerBinding {
  event: string;
  handler: () => void;
}

interface WorldmapLifecycleFixture {
  debugWindow: {
    testMaterialSharing?: () => void;
    testTroopDiffFx?: (diff?: number) => void;
  };
  listenerAdds: ListenerBinding[];
  listenerRemoves: ListenerBinding[];
  destroyCalls: {
    armyManager: number;
    structureManager: number;
    fxManager: number;
    resourceFXManager: number;
  };
  setup: () => void;
  switchOff: () => void;
  destroy: () => void;
}

export function createWorldmapLifecycleFixture(): WorldmapLifecycleFixture {
  const listenerAdds: ListenerBinding[] = [];
  const listenerRemoves: ListenerBinding[] = [];
  const urlChangedHandler = () => {};
  const debugWindow: {
    testMaterialSharing?: () => void;
    testTroopDiffFx?: (diff?: number) => void;
  } = {};

  let isUrlChangedListenerAttached = false;
  const destroyCalls = {
    armyManager: 0,
    structureManager: 0,
    fxManager: 0,
    resourceFXManager: 0,
  };

  const syncUrlChangedListenerLifecycle = (phase: "setup" | "switchOff" | "destroy") => {
    const decision = resolveUrlChangedListenerLifecycle({
      phase,
      isUrlChangedListenerAttached,
    });

    if (decision.shouldAttach) {
      listenerAdds.push({ event: "urlChanged", handler: urlChangedHandler });
    }
    if (decision.shouldDetach) {
      listenerRemoves.push({ event: "urlChanged", handler: urlChangedHandler });
    }

    isUrlChangedListenerAttached = decision.nextIsUrlChangedListenerAttached;
  };

  return {
    debugWindow,
    listenerAdds,
    listenerRemoves,
    destroyCalls,
    setup() {
      installWorldmapDebugHooks(debugWindow, {
        testMaterialSharing: () => {},
        testTroopDiffFx: () => {},
      });
      syncUrlChangedListenerLifecycle("setup");
    },
    switchOff() {
      syncUrlChangedListenerLifecycle("switchOff");
    },
    destroy() {
      this.switchOff();
      uninstallWorldmapDebugHooks(debugWindow);
      destroyWorldmapOwnedManagers({
        armyManager: {
          destroy: () => {
            destroyCalls.armyManager += 1;
          },
        },
        structureManager: {
          destroy: () => {
            destroyCalls.structureManager += 1;
          },
        },
        fxManager: {
          destroy: () => {
            destroyCalls.fxManager += 1;
          },
        },
        resourceFXManager: {
          destroy: () => {
            destroyCalls.resourceFXManager += 1;
          },
        },
      });
    },
  };
}
