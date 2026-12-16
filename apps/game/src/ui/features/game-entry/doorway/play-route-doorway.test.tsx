import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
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

import { aspectName, aspects, StructureType } from "@bibliothecadao/types";
import { PlayRouteDoorway } from "./play-route-doorway";
import { words } from "@/ui/design-system/kit/words";
import { getShortcutManager } from "@/utils/shortcuts/centralized-shortcut-manager";

afterEach(() => {
  state.entry = null;
  state.viewer = null;
});

const PLAYER = 0x456n;
const OWN_HOME = { entity_id: 7, category: StructureType.Realm, realm_id: 3098, name: "orh Kulh" };

const renderLiveDoorway = async (
  mode: "frontier" | "blitz" = "frontier",
  phase: "initial_sync" | "error" = "initial_sync",
  onStanding = () => {},
  startedAgo = 3600,
) => {
  const startedAt = Math.floor(Date.now() / 1000) - startedAgo;
  state.entry = {
    mode,
    dev_mode_on: false,
    status: startedAgo > 0 ? "Live" : "Registration",
    clock: {
      start_settling_at: startedAt,
      start_main_at: startedAt,
      scheduled_end_at: startedAt + 86_400,
      end_at: startedAt + 86_400,
    },
    player_state: { structures: [OWN_HOME] },
  };
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/g/0xa/4/map"]}>
        <Routes>
          <Route
            path="/g/:chain/:game/map"
            element={
              <PlayRouteDoorway
                phase={phase}
                audience="player"
                accountError={null}
                ended={false}
                refused={undefined}
                retry={() => {}}
                currentTaskLabel=""
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    ),
  );
  onStanding();
  const heading = container.querySelector("h1, h2")?.textContent ?? null;
  const loading = container.querySelector('[role="progressbar"]') !== null;
  const notStarted = container.textContent?.includes(words.doorway.notStarted) ?? false;
  const shown = [container.textContent, ...[...container.querySelectorAll("img")].map(({ alt }) => alt)].join(" ");
  await act(async () => root.unmount());
  return { heading, loading, notStarted, namesAnAspect: aspects.some(({ id }) => shown.includes(aspectName(id))) };
};

it("names the player's home as the game directory names it, a held Realm by its own name", async () => {
  state.viewer = PLAYER;
  expect((await renderLiveDoorway()).heading).toBe(words.doorway.enteringRealm(OWN_HOME.name));
});

it.each(["initial_sync", "error"] as const)(
  "names the home's Aspect in Frontier and none in Blitz, which has no Aspects, while it is in %s",
  async (phase) => {
    state.viewer = PLAYER;
    expect((await renderLiveDoorway("frontier", phase)).namesAnAspect).toBe(true);
    const blitz = await renderLiveDoorway("blitz", phase);
    expect(blitz.heading).toContain(OWN_HOME.name);
    expect(blitz.namesAnAspect).toBe(false);
  },
);

it("loads a Blitz match for its seated player before its start, which waits for its players to enter", async () => {
  state.viewer = PLAYER;
  const seated = await renderLiveDoorway("blitz", "initial_sync", () => {}, -60);
  expect(seated.notStarted).toBe(false);
  expect(seated.loading).toBe(true);
  expect((await renderLiveDoorway("frontier", "initial_sync", () => {}, -60)).notStarted).toBe(true);
});

it("keeps the game's keys off until it leaves, so none moves the game being loaded behind it", async () => {
  const changeRealm = vi.fn();
  const pressTab = () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
  getShortcutManager().registerShortcut({ id: "test.tab", key: "Tab", description: "", action: changeRealm });
  await renderLiveDoorway("blitz", "initial_sync", pressTab);
  expect(changeRealm).not.toHaveBeenCalled();
  pressTab();
  expect(changeRealm).toHaveBeenCalledOnce();
  getShortcutManager().destroy();
});

it("names no realm to a viewer with no account", async () => {
  expect((await renderLiveDoorway()).heading).toBeNull();
});

it("shows the waiting screen with Back to Play when /g/... opens a not-started game, and shows loading once its start passes, its row not read again", async () => {
  const startsAt = Math.floor(Date.now() / 1000) + 3 * 3600;
  const upcoming: NonNullable<typeof state.entry> = {
    mode: "frontier",
    dev_mode_on: false,
    status: "Registration",
    clock: {
      start_settling_at: startsAt,
      start_main_at: startsAt,
      scheduled_end_at: startsAt + 86_400,
      end_at: startsAt + 86_400,
    },
    player_state: null,
  };
  state.entry = upcoming;
  const container = document.createElement("div");
  const root = createRoot(container);
  const renderDoorway = () =>
    act(async () =>
      root.render(
        <MemoryRouter initialEntries={["/g/0xa/4/map"]}>
          <Routes>
            <Route
              path="/g/:chain/:game/map"
              element={
                <PlayRouteDoorway
                  phase="select_world"
                  audience="player"
                  accountError={null}
                  ended={false}
                  refused={undefined}
                  retry={() => {}}
                  currentTaskLabel=""
                />
              }
            />
            <Route path="/" element={<p data-play-home>Play home</p>} />
          </Routes>
        </MemoryRouter>,
      ),
    );
  try {
    await renderDoorway();
    expect(container.textContent).toContain(words.doorway.notStarted);
    expect(container.textContent).toContain("Starts ");
    expect(container.textContent).not.toContain(words.doorway.realm);
    expect(container.textContent).not.toContain("Step 2 of 4");
    expect(container.querySelector('[role="progressbar"]')).toBeNull();

    const opened = startsAt - 4 * 3600;
    state.entry = { ...upcoming, clock: { ...upcoming.clock, start_settling_at: opened, start_main_at: opened } };
    await renderDoorway();
    expect(container.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(container.textContent).not.toContain(words.doorway.notStarted);

    state.entry = upcoming;
    await renderDoorway();
    const back = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === words.doorway.backToPlay,
    )!;
    await act(async () => back.click());
    expect(container.querySelector("[data-play-home]")?.textContent).toBe("Play home");
  } finally {
    await act(async () => root.unmount());
  }
});
