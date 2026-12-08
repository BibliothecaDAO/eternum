import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  entry: null as {
    mode: "frontier";
    status: "Created" | "Registration" | "Live" | "Ended" | "Settled";
    clock: { start_settling_at: number; start_main_at: number; scheduled_end_at: number; end_at: number };
    player_state: { structures: { entity_id: number; category: number; realm_id: number; name: string }[] } | null;
  } | null,
  viewer: null as bigint | null,
  selected: 0,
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
vi.mock("@/hooks/store/use-ui-store", () => ({
  useUIStore: (selector: (s: { structureEntityId: number; isSpectating: boolean }) => unknown) =>
    selector({ structureEntityId: state.selected, isSpectating: false }),
}));
vi.mock("@/ui/debug/boot-debug-panel", () => ({ BootDebugPanel: () => null }));

import type { GameClientSetup } from "@bibliothecadao/eternum/game-client";
import { getRealmNameById } from "@bibliothecadao/eternum";
import { StructureType } from "@bibliothecadao/types";
import { PlayRouteDoorway } from "./play-route-doorway";
import { DOORWAY_WORDS } from "@/ui/design-system/kit/words";

afterEach(() => {
  state.entry = null;
  state.viewer = null;
  state.selected = 0;
});

const PLAYER = 0x456n;
const RIVAL = 0x789n;
const RIVAL_REALM = { entity_id: 40, realm_id: 1996 };
const OWN_HOME = { entity_id: 7, category: StructureType.Realm, realm_id: 3098, name: "orh Kulh" };

const clientHolding = (owner: bigint) =>
  ({
    store: {
      get: (table: string) =>
        table === "Structure"
          ? {
              entity_id: RIVAL_REALM.entity_id,
              owner,
              base: { category: StructureType.Realm },
              metadata: { realm_id: RIVAL_REALM.realm_id, order: 0, has_wonder: false },
            }
          : undefined,
      require: () => ({ created_release_id: 1 }),
    },
  }) as unknown as GameClientSetup;

const renderLiveDoorway = async (setup: GameClientSetup) => {
  const startedAt = Math.floor(Date.now() / 1000) - 3600;
  state.entry = {
    mode: "frontier",
    status: "Live",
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
                phase="initial_sync"
                audience="player"
                setup={setup}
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
  const heading = container.querySelector("h1")?.textContent ?? null;
  await act(async () => root.unmount());
  return heading;
};

it("names the player's own founded home while a rival's realm is still the selection from their last visit", async () => {
  state.viewer = PLAYER;
  state.selected = RIVAL_REALM.entity_id;
  const heading = await renderLiveDoorway(clientHolding(RIVAL));
  expect(heading).toBe(DOORWAY_WORDS.enteringRealm(OWN_HOME.name));
  expect(heading).not.toBe(DOORWAY_WORDS.enteringRealm(getRealmNameById(RIVAL_REALM.realm_id)));
});

it("names the selected realm from the game's own facts once it is the player's", async () => {
  state.viewer = PLAYER;
  state.selected = RIVAL_REALM.entity_id;
  expect(await renderLiveDoorway(clientHolding(PLAYER))).toBe(
    DOORWAY_WORDS.enteringRealm(getRealmNameById(RIVAL_REALM.realm_id)),
  );
});

it("names no realm to a viewer with no account", async () => {
  state.selected = RIVAL_REALM.entity_id;
  expect(await renderLiveDoorway(clientHolding(RIVAL))).toBeNull();
});

it("shows the waiting screen with Back to Play when /g/... opens a not-started game, and shows loading once Live", async () => {
  const startsAt = Math.floor(Date.now() / 1000) + 3 * 3600;
  state.entry = {
    mode: "frontier",
    status: "Registration",
    clock: {
      start_settling_at: startsAt,
      start_main_at: startsAt,
      scheduled_end_at: startsAt + 86_400,
      end_at: startsAt + 86_400,
    },
    player_state: null,
  };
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
                  setup={null}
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
    expect(container.textContent).toContain(DOORWAY_WORDS.notStarted);
    expect(container.textContent).toContain("Starts ");
    expect(container.textContent).not.toContain(DOORWAY_WORDS.realm);
    expect(container.textContent).not.toContain("Step 2 of 4");
    expect(container.querySelector('[role="progressbar"]')).toBeNull();

    state.entry = { ...state.entry, status: "Live" };
    await renderDoorway();
    expect(container.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(container.textContent).not.toContain(DOORWAY_WORDS.notStarted);

    state.entry = { ...state.entry, status: "Registration" };
    await renderDoorway();
    const back = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent === DOORWAY_WORDS.backToPlay,
    )!;
    await act(async () => back.click());
    expect(container.querySelector("[data-play-home]")?.textContent).toBe("Play home");
  } finally {
    await act(async () => root.unmount());
  }
});
