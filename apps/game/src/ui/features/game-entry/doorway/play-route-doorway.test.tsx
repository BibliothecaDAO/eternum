import { afterEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  entry: null as {
    mode: "frontier" | "blitz";
    dev_mode_on: boolean;
    status: "Created" | "Registration" | "Live" | "Ended" | "Settled";
    clock: { start_settling_at: number; start_main_at: number; scheduled_end_at: number; end_at: number };
    player_state: { structures: { entity_id: number; category: number; realm_id: number; name: string }[] } | null;
  } | null,
  viewer: null as bigint | null,
}));

vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "anonymous" }),
}));
vi.mock("@/hooks/use-game-entry", () => ({ useGameEntry: () => ({ data: state.entry }) }));
vi.mock("@/hooks/store/use-account-store", () => ({
  useAccountStore: (selector: (s: { account: null }) => unknown) => selector({ account: null }),
  useAccountAddress: () => state.viewer,
}));
vi.mock("@/ui/debug/boot-debug-panel", () => ({ BootDebugPanel: () => null }));

import { StructureType } from "@bibliothecadao/types";
import { ISLANDS_PATH } from "@/launcher/places-route";
import { buttonSaying, dialogIn, leaveLauncherPages, openLauncherPage, press } from "@/testing/launcher-page";
import { usePlayRouteReadinessStore } from "@/game-entry/play-route-readiness-store";
import { PlayRouteDoorway } from "./play-route-doorway";
import { words } from "@/ui/design-system/kit/words";
import { getShortcutManager } from "@/utils/shortcuts/centralized-shortcut-manager";

afterEach(async () => {
  await leaveLauncherPages();
  state.entry = null;
  state.viewer = null;
});

const PLAYER = 0x456n;
const OWN_HOME = { entity_id: 7, category: StructureType.Realm, realm_id: 3098, name: "orh Kulh" };

const GAME = "/g/0xa/4/map";
const HOUR = 3600;
const now = () => Math.floor(Date.now() / 1000);

const gameStarting = (mode: "frontier" | "blitz", startsAt: number): NonNullable<typeof state.entry> => ({
  mode,
  dev_mode_on: false,
  status: startsAt <= now() ? "Live" : "Registration",
  clock: {
    start_settling_at: startsAt,
    start_main_at: startsAt,
    scheduled_end_at: startsAt + 86_400,
    end_at: startsAt + 86_400,
  },
  player_state: { structures: [OWN_HOME] },
});

const stand = (props: Partial<Parameters<typeof PlayRouteDoorway>[0]> = {}) =>
  openLauncherPage(
    {
      [GAME]: (
        <PlayRouteDoorway
          phase="initial_sync"
          audience="player"
          accountError={null}
          ended={false}
          refused={undefined}
          retry={() => {}}
          currentTaskLabel=""
          {...props}
        />
      ),
    },
    { at: GAME },
  );

it("offers a player with a realm to open it when the map cannot be drawn, and nobody else", async () => {
  state.entry = gameStarting("frontier", now() - HOUR);
  usePlayRouteReadinessStore.setState({ sceneFailure: { scene: "map" } as never });
  const offers = async () => {
    const { page } = await stand({ phase: "error" });
    const offered = buttonSaying(page, words.doorway.openRealm) !== undefined;
    await leaveLauncherPages();
    return offered;
  };
  expect(await offers()).toBe(false);
  state.viewer = PLAYER;
  expect(await offers()).toBe(true);
  usePlayRouteReadinessStore.setState({ sceneFailure: null });
});

it("loads a Blitz match for its seated player before its start, which waits for its players to enter", async () => {
  state.viewer = PLAYER;
  state.entry = gameStarting("blitz", now() + 60);
  expect(dialogIn((await stand()).page)).toBeNull();
  await leaveLauncherPages();
  state.entry = gameStarting("frontier", now() + 60);
  expect(dialogIn((await stand()).page)!.textContent).toContain(words.doorway.notStarted);
});

it("keeps the game's keys off until it leaves, so none moves the game being loaded behind it", async () => {
  const changeRealm = vi.fn();
  const pressTab = () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
  getShortcutManager().registerShortcut({ id: "test.tab", key: "Tab", description: "", action: changeRealm });
  state.entry = gameStarting("blitz", now() - HOUR);
  await stand();
  pressTab();
  expect(changeRealm).not.toHaveBeenCalled();
  await leaveLauncherPages();
  pressTab();
  expect(changeRealm).toHaveBeenCalledOnce();
  getShortcutManager().destroy();
});

it("says a game opened too early has not started, and lets it load once its start passes, its row not read again", async () => {
  state.entry = { ...gameStarting("frontier", now() + 3 * HOUR), player_state: null };
  const { page, draw } = await stand({ phase: "select_world" });
  expect(dialogIn(page)!.textContent).toContain(words.doorway.notStarted);
  state.entry = { ...gameStarting("frontier", now() - HOUR), player_state: null };
  await draw();
  expect(dialogIn(page)).toBeNull();
});

it("leads back to the islands from a game that has not started", async () => {
  state.entry = gameStarting("frontier", now() + 3 * HOUR);
  const { page } = await stand();
  await press(dialogIn(page)!, words.back);
  expect(page.querySelector("[data-where]")?.textContent).toBe(ISLANDS_PATH);
});
