import type GameRenderer from "../three/game-renderer";

type GameRendererLike = Pick<GameRenderer, "destroy" | "initScene" | "initStats">;
type PageHideListener = (event: Pick<PageTransitionEvent, "persisted">) => void;

interface GameRendererSessionWindow {
  addEventListener(type: "pagehide", listener: PageHideListener): void;
  removeEventListener(type: "pagehide", listener: PageHideListener): void;
}

interface CreateGameRendererSessionInput {
  createRenderer: () => GameRendererLike;
  enableDevTools: boolean;
  windowObject?: GameRendererSessionWindow;
}

export interface GameRendererSession {
  cleanup(): void;
  initialize(): Promise<void>;
}

export function createGameRendererSession(input: CreateGameRendererSessionInput): GameRendererSession {
  // Construction starts the GPU handshake; scene initialization waits for synced game config.
  const renderer = input.createRenderer();
  let disposed = false;
  const managed = createBrowserManagedRendererSession({
    renderer,
    windowObject: input.windowObject ?? window,
    onDispose: () => {
      disposed = true;
    },
  });
  let initialization: Promise<void> | undefined;
  const cleanup = () => {
    disposed = true;
    managed.cleanup();
  };
  const initialize = async () => {
    if (disposed) throw new Error("Renderer session was disposed before scene initialization");
    try {
      await renderer.initScene();
      if (disposed) throw new Error("Renderer session was disposed during scene initialization");
      if (input.enableDevTools) renderer.initStats();
    } catch (error) {
      cleanup();
      throw error;
    }
  };
  return { cleanup, initialize: () => (initialization ??= initialize()) };
}

function createBrowserManagedRendererSession(input: {
  renderer: GameRendererLike;
  windowObject: GameRendererSessionWindow;
  onDispose: () => void;
}): Pick<GameRendererSession, "cleanup"> {
  let isDestroyed = false;

  const cleanup = () => {
    if (isDestroyed) {
      return;
    }

    isDestroyed = true;
    input.onDispose();

    try {
      input.renderer.destroy();
    } catch (error) {
      console.error("Error during GameRenderer cleanup:", error);
    } finally {
      input.windowObject.removeEventListener("pagehide", cleanupOnLeaving);
    }
  };
  const cleanupOnLeaving: PageHideListener = (event) => {
    if (!event.persisted) cleanup();
  };

  input.windowObject.addEventListener("pagehide", cleanupOnLeaving);

  return {
    cleanup,
  };
}
