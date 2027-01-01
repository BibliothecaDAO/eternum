import { InGame } from "@/testing/in-game";
import { raceGoalFact } from "@/lab/game/race-scenario";
import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { configManager } from "@bibliothecadao/eternum";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const { startVisit, leader, board, signedIn, watching } = vi.hoisted(() => {
  const leader = { address: "0xa1", structure_id: "7" };
  return {
    startVisit: vi.fn(),
    leader,
    board: { data: [leader] as unknown[] },
    signedIn: { player: null as string | null },
    watching: { visit: null as { player: string } | null },
  };
});
vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQuery: ({ enabled }: { enabled: boolean }) => ({ data: enabled ? board.data : undefined }),
}));
vi.mock("@bibliothecadao/eternum/game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum/game-client")>()),
  requireShard: () => ({ url: "https://example.test" }),
}));
vi.mock("@/sync/active-game-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/sync/active-game-client")>()),
  startRealmVisit: startVisit,
  useRealmVisit: () => watching.visit,
}));
vi.mock("@/shell/herald", () => ({ useRealmsPlayer: () => ({ data: signedIn.player }) }));

import {
  isEntryDestinationSettled,
  resetEntryDestination,
  whenEntryDestinationSettled,
} from "@/game-entry/entry-destination";
import { accountAddress, useAccountStore } from "@/hooks/store/use-account-store";
import { overrideSpectateIntent } from "@/utils/spectator-session";
import { useSpectatorWatch } from "./spectator-watch";

const Hud = () => {
  useSpectatorWatch();
  return null;
};

const mounted = (store = new NativeFactStore()) => {
  configManager.setActiveGame(1);
  const root = createRoot(document.createElement("div"));
  const redraw = () =>
    act(() =>
      root.render(
        <InGame store={store}>
          <Hud />
        </InGame>,
      ),
    );
  redraw();
  return { redraw, stop: () => act(() => root.unmount()) };
};

const legacyHud = () => {
  const store = new NativeFactStore();
  store.setSnapshot({ gameId: 1, actor: null, complete: true, timestamp: 1 });
  return mounted(store);
};

describe("a spectator", () => {
  it("watches the season's leader, while a signed-in player is never moved", () => {
    resetEntryDestination();
    startVisit.mockClear();
    useAccountStore.setState({ account: { address: "0x111" } as never });
    legacyHud().stop();
    expect(startVisit).not.toHaveBeenCalled();

    useAccountStore.setState({ account: null });
    legacyHud().stop();
    expect(startVisit).toHaveBeenCalledWith({ player: "0xa1", structureId: 7, opensOn: "map" });
  });

  it("waits for the rules and opens the map without a player ranking in an Aspect race", async () => {
    resetEntryDestination();
    useAccountStore.setState({ account: null });
    startVisit.mockClear();
    const store = new NativeFactStore();
    const hud = mounted(store);
    try {
      expect(isEntryDestinationSettled()).toBe(false);
      act(() => {
        store.applyFacts([raceGoalFact()]);
      });
      expect(startVisit).not.toHaveBeenCalled();
      await expect(whenEntryDestinationSettled()).resolves.toBeNull();
    } finally {
      hud.stop();
    }
  });

  it("leaves the map nothing to open on when the season has no leader to watch", async () => {
    resetEntryDestination();
    useAccountStore.setState({ account: null });
    board.data = [];
    startVisit.mockClear();

    legacyHud().stop();

    expect(startVisit).not.toHaveBeenCalled();
    await expect(whenEntryDestinationSettled()).resolves.toBeNull();
    board.data = [leader];
  });

  describe("entered to spectate while an account is still held", () => {
    const enterToSpectate = () => {
      resetEntryDestination();
      useAccountStore.setState({ account: { address: "0x111" } as never });
      overrideSpectateIntent(true);
      startVisit.mockClear();
      expect(accountAddress()).toBeNull();
    };

    it("watches the season's leader", () => {
      enterToSpectate();
      try {
        legacyHud().stop();
        expect(startVisit).toHaveBeenCalledWith({ player: "0xa1", structureId: 7, opensOn: "map" });
      } finally {
        overrideSpectateIntent(false);
      }
    });

    it("leaves the map nothing to open on when the season has no leader", async () => {
      enterToSpectate();
      board.data = [];
      try {
        legacyHud().stop();
        expect(startVisit).not.toHaveBeenCalled();
        await expect(whenEntryDestinationSettled()).resolves.toBeNull();
      } finally {
        overrideSpectateIntent(false);
        board.data = [leader];
      }
    });
  });

  it("opens the watched realm only when the address names no place", () => {
    useAccountStore.setState({ account: null });
    startVisit.mockClear();
    const entered = window.location.href;
    try {
      window.history.replaceState(null, "", "/g/0x4445/1/map?col=-1968759586&row=-2000471286&spectate=true");
      legacyHud().stop();
      expect(startVisit).toHaveBeenCalledWith({ player: "0xa1", structureId: 7, opensOn: null });

      window.history.replaceState(null, "", "/g/0x4445/1/map?spectate=true");
      legacyHud().stop();
      expect(startVisit).toHaveBeenLastCalledWith({ player: "0xa1", structureId: 7, opensOn: "map" });
    } finally {
      window.history.replaceState(null, "", entered);
    }
  });

  describe("a signed-in player watching the season they played (live-qa-night P3-10)", () => {
    const own = { address: "0x0b0b", structure_id: "42" };
    const enterToSpectate = () => {
      resetEntryDestination();
      useAccountStore.setState({ account: null });
      overrideSpectateIntent(true);
      board.data = [leader, own];
      watching.visit = null;
      startVisit.mockClear();
    };
    afterEach(() => {
      overrideSpectateIntent(false);
      board.data = [leader];
      signedIn.player = null;
      watching.visit = null;
    });

    it("watches their own realm, not the leader", () => {
      enterToSpectate();
      signedIn.player = "0xb0b";
      legacyHud().stop();
      expect(startVisit).toHaveBeenCalledTimes(1);
      expect(startVisit).toHaveBeenCalledWith({ player: "0x0b0b", structureId: 42, opensOn: "map" });
    });

    it("moves from the leader to their own realm once the session names them", () => {
      enterToSpectate();
      const hud = legacyHud();
      expect(startVisit).toHaveBeenLastCalledWith({ player: "0xa1", structureId: 7, opensOn: "map" });
      watching.visit = { player: "0xa1" };

      signedIn.player = "0xb0b";
      hud.redraw();

      expect(startVisit).toHaveBeenLastCalledWith({ player: "0x0b0b", structureId: 42, opensOn: "map" });
      hud.stop();
    });

    it("keeps a realm they chose to watch", () => {
      enterToSpectate();
      watching.visit = { player: "0xc3" };
      const hud = legacyHud();
      signedIn.player = "0xb0b";
      hud.redraw();

      expect(startVisit).not.toHaveBeenCalled();
      hud.stop();
    });
  });
});
