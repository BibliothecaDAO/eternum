import type { GameClientSetup as SetupResult } from "@bibliothecadao/eternum/game-client";
import { wantsLessMotion } from "@/hooks/store/use-world-appearance-store";
import GameRenderer from "../three/game-renderer";
import { createGameRendererSession, type GameRendererSession } from "./game-renderer-session";

let activeGameRendererSession: GameRendererSession | null = null;

export const prepareGameRenderer = (setupResult: SetupResult, enableDevTools: boolean): GameRendererSession => {
  activeGameRendererSession?.cleanup();
  const session = createGameRendererSession({
    createRenderer: () => new GameRenderer(setupResult, wantsLessMotion),
    enableDevTools,
  });
  activeGameRendererSession = session;
  return {
    initialize: session.initialize,
    cleanup: () => {
      session.cleanup();
      if (activeGameRendererSession === session) activeGameRendererSession = null;
    },
  };
};
