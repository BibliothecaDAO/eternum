import { aspectName, catalogOrder } from "@bibliothecadao/types";
import { act, useEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { goTo } = vi.hoisted(() => ({ goTo: vi.fn() }));
vi.mock("@/hooks/helpers/use-navigate", () => ({ useGoToStructure: () => goTo }));
vi.mock("@/hooks/use-player-profile", () => ({
  usePlayerDisplayName: () => "Rival",
  usePlayerName: () => ({ state: "named", text: "Rival", claimed: true }),
  usePlayerProfile: () => ({ name: "Rival", portrait: null, known: true }),
}));
vi.mock("@bibliothecadao/eternum", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bibliothecadao/eternum")>()),
  structureMapPosition: () => ({ x: 4, y: 5, alt: false }),
}));

import { GameProvider } from "@/hooks/context/game-context";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { useAccountStore } from "@/hooks/store/use-account-store";
import {
  disposeGameSyncSession,
  installActiveGameClient,
  startRealmVisit,
  useRealmVisit,
} from "@/sync/active-game-client";
import { configManager, type GameClient } from "@bibliothecadao/eternum";
import { type GameClientSetup, NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { drawPart, spokenName } from "@/testing/drawn-part";
import { hudLook } from "@/three/ui/hud-look";
import { words } from "@/ui/design-system/kit/words";

import { useVisitView } from "../frame/use-watching";
import { type VisitView, visitFoot, watchedChip } from "../frame/watching";
import { useRealmVisitNavigation, useVisitedRealm } from "./realm-visit";

const look = hudLook("frontier", false);

const realmRow = (entityId: number, owner: string) => ({
  model: "Structure",
  key: `0x${entityId.toString(16)}`,
  value: {
    game_id: 1,
    entity_id: entityId,
    owner,
    base: {
      category: 1,
      level: 0,
      created_at: "0x1",
      troop_max_guard_count: 0,
      troop_max_explorer_count: 0,
      starting_troops_granted: false,
    },
    resources_packed: "0x0",
    metadata: {
      realm_id: entityId,
      village_realm: 0,
      mine_kind: 0,
      deepest_depth: 0,
      has_wonder: false,
      order: 0,
    },
  },
});

let host: HTMLDivElement;
let root: Root;
let store: NativeFactStore;
const visit = vi.fn();

beforeEach(() => {
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  store = new NativeFactStore();
  store.applyFacts([realmRow(7, "0x111")] as never);
  useAccountStore.setState({ account: { address: "0x111" } as never });
  installActiveGameClient({ connect: vi.fn(), disconnect: vi.fn(), dispose: vi.fn(), visit } as unknown as GameClient);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  goTo.mockImplementation((id, _position, _map, options) =>
    useUIStore.setState({ structureEntityId: id, isSpectating: options?.spectator ?? false }),
  );
  goTo.mockClear();
  visit.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  disposeGameSyncSession();
  vi.restoreAllMocks();
});

type Home = Parameters<typeof useVisitView>[0];

const VisitHud = ({ home }: { home: Home }) => {
  useRealmVisitNavigation(home);
  const visit = useVisitView(home, useVisitedRealm(useRealmVisit()));
  return visit ? <DrawnFoot visit={visit} /> : null;
};

const DrawnFoot = ({ visit }: { visit: VisitView }) => {
  const at = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const { surface, clear } = drawPart(look, visitFoot(look, visit, false));
    at.current!.append(surface);
    return clear;
  }, [visit]);
  return <div ref={at} />;
};

const renderFoot = (home: Home = store.require("Structure", { game_id: 1, entity_id: 7 })) =>
  act(() =>
    root.render(
      <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
        <VisitHud home={home} />
      </GameProvider>,
    ),
  );

const pressLeave = () =>
  act(() => [...host.querySelectorAll("button")].find((button) => spokenName(button) === words.leave)!.click());

describe("a realm visit", () => {
  it("marks the visited realm by its Aspect, its Order only in the tip, and its owner in their own Aspect", () => {
    const visited = realmRow(8, "0x222");
    store.applyFacts([
      { ...visited, value: { ...visited.value, metadata: { ...visited.value.metadata, order: 1 } } },
      { model: "HomeAspect", key: "0x1:8", value: { game_id: 1, home: 8, aspect: 3 } },
    ] as never);
    const seen: (VisitView | null)[] = [];
    const Read = () => {
      seen.push(useVisitView(null, store.require("Structure", { game_id: 1, entity_id: 8 })));
      return null;
    };
    act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: null }));
    act(() =>
      root.render(
        <GameProvider value={{ store } as unknown as GameClientSetup} account={{ address: "0x111" } as never}>
          <Read />
        </GameProvider>,
      ),
    );
    const view = seen.at(-1)!;
    expect(view.player).toEqual({ name: "Rival", aspect: 3 });
    expect(view.crest).toMatchObject({ label: aspectName(1), tip: catalogOrder(1).fullOrderName });
  });

  it("names the spectated player on their chip and opens on press", () => {
    const onOpen = vi.fn();
    const { surface, clear } = drawPart(look, watchedChip(look, { name: "Rival", aspect: 3 }, onOpen));
    const button = surface.querySelector("button")!;
    expect(spokenName(button)).toBe("Rival");
    button.click();
    expect(onOpen).toHaveBeenCalledOnce();
    clear();
  });

  it("streams the visited realm, opens it as a spectator once it arrives, and leaves for home whole", () => {
    renderFoot();
    expect(host.textContent).toBe("");

    act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: "realm" }));
    expect(visit).toHaveBeenLastCalledWith("0x222");
    const foot = () => host.querySelector('[role="status"]')!;
    expect(foot().getAttribute("aria-label")).toBe("Visit Rival");
    expect(foot().getAttribute("aria-busy")).toBe("true");
    expect(foot().textContent).toContain("Rival");
    expect(goTo).not.toHaveBeenCalled();

    // Herald's visit scope brings the realm in: it opens once, read-only.
    act(() => store.applyFacts([realmRow(8, "0x222")] as never));
    expect(goTo).toHaveBeenCalledOnce();
    expect(goTo).toHaveBeenLastCalledWith(8, expect.anything(), false, { spectator: true });
    expect(foot().getAttribute("aria-busy")).toBeNull();

    pressLeave();
    expect(visit).toHaveBeenLastCalledWith(null);
    expect(goTo).toHaveBeenLastCalledWith(7, expect.anything(), false, { spectator: false });
    expect(host.textContent).toBe("");
  });

  it("leaves the scene to the route for a spectator's watch: its realm arriving moves nothing", () => {
    renderFoot();
    act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: null }));
    act(() => store.applyFacts([realmRow(8, "0x222")] as never));

    expect(goTo).not.toHaveBeenCalled();
    expect(host.querySelector('[role="status"]')?.getAttribute("aria-label")).toBe("Visit Rival");
  });

  it("opens a spectator's watch on the world map at the watched realm, not on its board", () => {
    renderFoot(null);
    act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: "map" }));
    act(() => store.applyFacts([realmRow(8, "0x222")] as never));

    expect(goTo).toHaveBeenCalledOnce();
    expect(goTo).toHaveBeenLastCalledWith(8, expect.anything(), true, { spectator: true });
  });

  it("opens a realm already watched when the player asks to visit it, each time they ask, and only then", () => {
    renderFoot();
    act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: null }));
    act(() => store.applyFacts([realmRow(8, "0x222")] as never));
    expect(goTo).not.toHaveBeenCalled();

    // The season board's Visit of the realm being watched: the transport has nothing new to stream, the realm opens.
    act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: "realm" }));
    expect(goTo).toHaveBeenCalledOnce();
    expect(goTo).toHaveBeenLastCalledWith(8, expect.anything(), false, { spectator: true });

    // A later fact about that realm opens nothing again.
    act(() =>
      store.applyFacts([
        { ...realmRow(8, "0x222"), value: { ...realmRow(8, "0x222").value, owner: "0x222" } },
      ] as never),
    );
    expect(goTo).toHaveBeenCalledOnce();

    // Back on the map, Visit again: it opens again.
    act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: "realm" }));
    expect(goTo).toHaveBeenCalledTimes(2);
  });

  it("ends with the account that started it", () => {
    renderFoot();
    act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: "realm" }));
    act(() => useAccountStore.setState({ account: { address: "0x333" } as never }));
    expect(host.textContent).toBe("");
  });
});

// A place shared in chat out of the player's view (playtest 29 October 2026, B5): its owner's realm visited, opened as
// the visit opens any realm, read-only, on the place's tile with it selected, and Leave returns home.
describe("a visit opened from a place shared in chat", () => {
  const sharedArmy = {
    tile: { col: 752, row: 51, alt: true },
    select: { kind: "army" as const, entityId: 31, tile: "own" as const },
  };

  it("opens the place read-only on its tile once the realm arrives, then Leave returns home", () => {
    useUIStore.setState({ isSpectating: false, structureEntityId: 7 });
    renderFoot();
    act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: sharedArmy }));
    expect(visit).toHaveBeenLastCalledWith("0x222");
    expect(goTo).not.toHaveBeenCalled();

    act(() => store.applyFacts([realmRow(8, "0x222")] as never));
    expect(goTo).toHaveBeenCalledOnce();
    const [realm, position, onMap, options] = goTo.mock.calls[0];
    expect([realm, position.getContract(), onMap, options]).toEqual([8, { x: 752, y: 51 }, true, { spectator: true }]);
    expect(useUIStore.getState().mapLayer).toBe(true);
    expect(useUIStore.getState().mapSelection).toEqual(sharedArmy.select);
    expect(useUIStore.getState().isSpectating).toBe(true);

    pressLeave();
    expect(visit).toHaveBeenLastCalledWith(null);
    expect(goTo).toHaveBeenLastCalledWith(7, expect.anything(), false, { spectator: false });
    expect(useUIStore.getState().isSpectating).toBe(false);
    expect(host.textContent).toBe("");
  });

  it("opens a shared realm on its own tile, selected as the realm", () => {
    renderFoot();
    act(() =>
      startRealmVisit({
        player: "0x222",
        structureId: 8,
        opensOn: { tile: { col: 750, row: 50, alt: false }, select: { kind: "structure", entityId: 8 } },
      }),
    );
    act(() => store.applyFacts([realmRow(8, "0x222")] as never));
    const [realm, position, onMap, options] = goTo.mock.calls.at(-1)!;
    expect([realm, position.getContract(), onMap, options]).toEqual([8, { x: 750, y: 50 }, true, { spectator: true }]);
  });
});

it("returns the viewing selection home when replacing the gameplay account clears a visit", () => {
  renderFoot();
  act(() => store.applyFacts([realmRow(8, "0x222")] as never));
  act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: "realm" }));
  useUIStore.setState({ isSpectating: true, structureEntityId: 8 });
  goTo.mockClear();
  act(() => useAccountStore.setState({ account: { address: "0x111" } as never }));
  expect(host.textContent).toBe("");
  expect(goTo).toHaveBeenCalledWith(7, expect.anything(), false, { spectator: false });
});

it("returns home when the replacement account's realm arrives after the visit clears", () => {
  renderFoot(null);
  act(() => store.applyFacts([realmRow(8, "0x222")] as never));
  act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: "realm" }));
  goTo.mockClear();
  act(() => useAccountStore.setState({ account: { address: "0x111" } as never }));
  expect(goTo).not.toHaveBeenCalled();
  renderFoot();
  expect(goTo).toHaveBeenCalledWith(7, expect.anything(), false, { spectator: false });
});

it("replays no visit once the viewer moved on from its arrival", () => {
  act(() => store.applyFacts([realmRow(8, "0x222")] as never));
  act(() => startRealmVisit({ player: "0x222", structureId: 8, opensOn: "map" }));
  renderFoot(null);
  expect(goTo).toHaveBeenCalledOnce();
  goTo.mockClear();
  renderFoot(null);
  expect(host.querySelector("[role='status']")).not.toBeNull();
  expect(goTo).not.toHaveBeenCalled();
});
