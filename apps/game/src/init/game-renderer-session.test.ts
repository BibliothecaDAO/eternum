import { expect, it } from "vitest";

import { createGameRendererSession } from "./game-renderer-session";

type PageHideListener = (event: Pick<PageTransitionEvent, "persisted">) => void;

const startSession = () => {
  const listeners = new Set<PageHideListener>();
  const happened: string[] = [];
  createGameRendererSession({
    createRenderer: () => ({
      destroy: () => happened.push("renderer destroyed"),
      initScene: async () => {},
      initStats: () => {},
    }),
    enableDevTools: false,
    windowObject: {
      addEventListener: (_type, listener) => listeners.add(listener),
      removeEventListener: (_type, listener) => listeners.delete(listener),
    },
  });
  const hidePage = (persisted: boolean) => {
    happened.push(persisted ? "page kept in the back-forward cache" : "page left");
    listeners.forEach((listener) => listener({ persisted }));
  };
  return { happened, hidePage };
};

it("destroys the renderer once, when the page leaves, and keeps it for a page the back-forward cache keeps", () => {
  const { happened, hidePage } = startSession();
  hidePage(true);
  hidePage(false);
  hidePage(false);
  expect(happened).toEqual(["page kept in the back-forward cache", "page left", "renderer destroyed", "page left"]);
});
