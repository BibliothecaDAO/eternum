import { act, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Link } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const boot = vi.hoisted(() => ({
  snapshot: {
    phase: "handoff_scene",
    resolvedRequest: { entryMode: "player", resumeScene: "hex" },
  } as Record<string, unknown>,
}));
vi.mock("@/game-entry/play-route-boot", () => ({ usePlayRouteBootSnapshot: () => boot.snapshot }));
const facts = vi.hoisted(() => ({ own: [] as unknown[] }));
vi.mock("@/hooks/helpers/use-structures", () => ({ usePlayerStructures: () => facts.own }));
vi.mock("@/ui/layouts/game-entry-timeline", () => ({ markGameEntryMilestone: () => {} }));
const game = vi.hoisted(() => ({ rows: {} as Record<string, unknown>, absenceKnown: true, mode: "frontier" }));
vi.mock("@/hooks/context/game-context", () => ({
  useGame: () => ({
    setup: {
      store: {
        get: (model: string) => game.rows[model],
        absenceKnown: () => (game.absenceKnown ? { known: true } : { unknown: "INCOMPLETE_SNAPSHOT" }),
      },
    },
  }),
}));
vi.mock("@/hooks/helpers/use-native-facts", () => ({ useNativeRevision: () => 0 }));
vi.mock("@/config/game-modes", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getGameModeId: () => game.mode,
}));

import { resetEntryDestination, settleEntryDestination } from "@/game-entry/entry-destination";
import { usePlayRouteReadinessStore } from "@/game-entry/play-route-readiness-store";
import { configManager, Position, setBuildingCount } from "@bibliothecadao/eternum";
import { BuildingType, StructureType } from "@bibliothecadao/types";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { normalizePlayBootLocation } from "@/play/navigation/play-route-boot-normalization";
import { overrideSpectateIntent } from "@/utils/spectator-session";
import { PlaySceneHandoff } from "./play-scene-handoff";

const GAME = "/g/0x5245414c4d53/1";
const ENTRY = `${GAME}/map?col=-1882578126&row=-1882626526&boot=map-first&resumeScene=hex`;

afterEach(() => {
  useUIStore.setState({ structureEntityId: 0, isSpectating: false, worldMapReturnPosition: null });
  facts.own = [];
  game.rows = {};
  game.absenceKnown = true;
  game.mode = "frontier";
  resetEntryDestination();
  vi.restoreAllMocks();
});

/** The entry's answer for its realm, as the boot's structure choice gives it (initial-structure.ts). */
const entryOpens = (destination: Position | null) => act(async () => settleEntryDestination(destination));

const convergedMap = () => {
  overrideSpectateIntent(false);
  const token = usePlayRouteReadinessStore.getState().startBoot();
  usePlayRouteReadinessStore.getState().markWorldmapReady(token);
  usePlayRouteReadinessStore.getState().markWorldmapConverged(token);
};

const HomePress = () => {
  const home = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    home.current!.click();
  }, []);
  return <Link ref={home} to="/" />;
};

const mountHandoff = async (entry = ENTRY, leave = false) => {
  window.history.replaceState(window.history.state, "", entry);
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <BrowserRouter>
        {leave && <HomePress />}
        <PlaySceneHandoff />
      </BrowserRouter>,
    ),
  );
  return {
    where: () => new URL(window.location.href),
    unmount: () => act(async () => root.unmount()),
  };
};

it("hands a Frontier player off to their own realm's hex, and not before their realm is selected", async () => {
  convergedMap();
  facts.own = [{ entityId: 1, position: { x: 1, y: 1 } }];
  // The map converged while the entry still shows the spectator fallback, before the player's realm arrived.
  useUIStore.setState({ structureEntityId: 7, isSpectating: true, worldMapReturnPosition: { col: 5, row: 6 } });
  const ui = await mountHandoff();
  try {
    expect(`${ui.where().pathname}${ui.where().search}`).toBe(ENTRY);

    // The player's own realm is selected at today's site: the handoff opens it there.
    await act(async () =>
      useUIStore.setState({ structureEntityId: 1, isSpectating: false, worldMapReturnPosition: { col: 12, row: -3 } }),
    );
    expect(`${ui.where().pathname}${ui.where().search}`).toBe(ENTRY);
    await entryOpens(Position.fromContract({ x: 1, y: 1 }));
    expect(ui.where().pathname).toBe(`${GAME}/hex`);
    expect([ui.where().searchParams.get("col"), ui.where().searchParams.get("row")]).toEqual(["12", "-3"]);
    expect(ui.where().searchParams.get("resumeScene")).toBe("hex");
  } finally {
    await ui.unmount();
  }
});

it("hands a spectator off to the realm they watch when it arrives after the map converged", async () => {
  convergedMap();
  boot.snapshot = { ...boot.snapshot, resolvedRequest: { entryMode: "spectator", resumeScene: "hex" } };
  const ui = await mountHandoff();
  try {
    // A Frontier spectator's realm streams in with the leader's visit, after the snapshot and after the map converged.
    expect(`${ui.where().pathname}${ui.where().search}`).toBe(ENTRY);

    await act(async () =>
      useUIStore.setState({ structureEntityId: 5, isSpectating: true, worldMapReturnPosition: { col: 3, row: 4 } }),
    );
    await entryOpens(Position.fromContract({ x: 5, y: 8850 }));

    expect(ui.where().pathname).toBe(`${GAME}/hex`);
    expect([ui.where().searchParams.get("col"), ui.where().searchParams.get("row")]).toEqual(["3", "4"]);
  } finally {
    boot.snapshot = { ...boot.snapshot, resolvedRequest: { entryMode: "player", resumeScene: "hex" } };
    await ui.unmount();
  }
});

it("returns a spectator hex link to the map when the season has no realm", async () => {
  convergedMap();
  const entry = normalizePlayBootLocation(
    { pathname: `${GAME}/hex`, search: "?spectate=true" },
    { worldmapReady: false },
  )!;
  const previous = boot.snapshot;
  boot.snapshot = { ...previous, resolvedRequest: { entryMode: "spectator", resumeScene: "hex" } };
  const ui = await mountHandoff(entry);
  try {
    expect(ui.where().searchParams.get("resumeScene")).toBe("hex");
    await entryOpens(null);
    expect(`${ui.where().pathname}${ui.where().search}`).toBe(`${GAME}/map?spectate=true`);
  } finally {
    boot.snapshot = previous;
    overrideSpectateIntent(false);
    await ui.unmount();
  }
});

it("keeps a player with no realm to open on the map, dropping the resume instead of waiting", async () => {
  convergedMap();
  const ui = await mountHandoff();
  try {
    expect(`${ui.where().pathname}${ui.where().search}`).toBe(ENTRY);
    await entryOpens(null);
    expect(ui.where().pathname).toBe(`${GAME}/map`);
    expect(ui.where().searchParams.get("boot")).toBeNull();
    expect(ui.where().searchParams.get("resumeScene")).toBeNull();
  } finally {
    await ui.unmount();
  }
});

const OWN_REALM = { entityId: 7, category: StructureType.Realm, position: { x: 1, y: 1 } };
const siteOf = (structure: typeof OWN_REALM) => Position.fromContract(structure.position).getNormalized();

const realmStanding = (barracks: number) => {
  const [packed_counts_1, packed_counts_2, packed_counts_3] = setBuildingCount(
    BuildingType.ResourceKnightT1,
    [0n, 0n, 0n],
    barracks,
  );
  game.rows = { StructureBuildings: { packed_counts_1, packed_counts_2, packed_counts_3 } };
};

const enterFromPlay = async (leave = false) => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  overrideSpectateIntent(false);
  usePlayRouteReadinessStore.getState().startBoot();
  facts.own = [OWN_REALM];
  return mountHandoff(`${GAME}/map`, leave);
};

it("keeps Home when pressed as the first player structure supplies the map coordinates", async () => {
  const ui = await enterFromPlay(true);
  try {
    expect(ui.where().pathname).toBe("/");
  } finally {
    await ui.unmount();
  }
});

it("opens a new Frontier player's realm first, where its Barracks plot is lit, through the map's hand-off", async () => {
  const ui = await enterFromPlay();
  try {
    expect(ui.where().pathname).toBe(`${GAME}/map`);
    expect(ui.where().searchParams.get("boot")).toBe("map-first");
    expect(ui.where().searchParams.get("resumeScene")).toBe("hex");
    expect([ui.where().searchParams.get("col"), ui.where().searchParams.get("row")]).toEqual([
      String(siteOf(OWN_REALM).x),
      String(siteOf(OWN_REALM).y),
    ]);
  } finally {
    await ui.unmount();
  }
});

it("keeps an entry that opens the map at a site on the map while the boot runs, Barracks or not", async () => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  overrideSpectateIntent(false);
  usePlayRouteReadinessStore.getState().startBoot();
  facts.own = [OWN_REALM];
  const atSite = `${GAME}/map?col=12&row=34`;
  const ui = await mountHandoff(atSite);
  try {
    expect(`${ui.where().pathname}${ui.where().search}`).toBe(atSite);
  } finally {
    await ui.unmount();
  }
});

it("keeps an entry at the player's own Realm site on the map, as a lab world or a link enters, though the Realm has no first build", async () => {
  vi.spyOn(configManager, "getMapCenter").mockReturnValue(0);
  vi.spyOn(configManager, "getActiveGameId").mockReturnValue(1);
  overrideSpectateIntent(false);
  usePlayRouteReadinessStore.getState().startBoot();
  facts.own = [OWN_REALM];
  const atOwnSite = `${GAME}/map?col=${siteOf(OWN_REALM).x}&row=${siteOf(OWN_REALM).y}`;
  const ui = await mountHandoff(atOwnSite);
  try {
    expect(`${ui.where().pathname}${ui.where().search}`).toBe(atOwnSite);
  } finally {
    await ui.unmount();
  }
});

it("keeps a player whose realm has its Barracks on the map at their realm's site", async () => {
  realmStanding(1);
  const ui = await enterFromPlay();
  try {
    expect(ui.where().pathname).toBe(`${GAME}/map`);
    expect(ui.where().searchParams.get("resumeScene")).toBeNull();
    expect([ui.where().searchParams.get("col"), ui.where().searchParams.get("row")]).toEqual([
      String(siteOf(OWN_REALM).x),
      String(siteOf(OWN_REALM).y),
    ]);
  } finally {
    await ui.unmount();
  }
});

it("keeps a Blitz player on the map whatever their realm holds", async () => {
  game.mode = "blitz";
  const ui = await enterFromPlay();
  try {
    expect(ui.where().searchParams.get("resumeScene")).toBeNull();
    expect(ui.where().searchParams.get("col")).toBe(String(siteOf(OWN_REALM).x));
  } finally {
    await ui.unmount();
  }
});

it("waits on the map's address while the store cannot yet say whether the realm has built", async () => {
  game.absenceKnown = false;
  const ui = await enterFromPlay();
  try {
    expect(`${ui.where().pathname}${ui.where().search}`).toBe(`${GAME}/map`);
  } finally {
    await ui.unmount();
  }
});

it("keeps what the entry's history holds for Back when the match opens on the Realm and when a scene fails", async () => {
  const held = { idx: 0, pageBehind: true, kitSheets: ["realm"] };
  window.history.pushState(held, "", ENTRY.replace("/map?", "/hex?"));
  overrideSpectateIntent(false);
  const token = usePlayRouteReadinessStore.getState().startBoot();
  const entering = boot.snapshot;
  boot.snapshot = { ...entering, phase: "ready" };
  const ui = await mountHandoff(window.location.href);
  try {
    expect([window.location.pathname, new URLSearchParams(window.location.search).get("boot")]).toEqual([
      `${GAME}/hex`,
      null,
    ]);
    expect(window.history.state).toEqual(held);
    await act(async () => usePlayRouteReadinessStore.getState().markSceneFailed(token, "hex", new Error("not drawn")));
    expect(window.location.pathname).toBe(`${GAME}/map`);
    expect(window.history.state).toEqual(held);
  } finally {
    boot.snapshot = entering;
    await ui.unmount();
  }
});
