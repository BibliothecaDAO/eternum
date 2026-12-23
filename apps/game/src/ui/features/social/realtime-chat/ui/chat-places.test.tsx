// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real chat over the lab's game, its map the real one the HUD reads: only the map's movement stands in, as the
// test page has no game route to move on.
const moved = vi.hoisted(() => ({
  openOnMap: vi.fn(),
  selectArmy: vi.fn(),
  visit: vi.fn(),
  store: null as unknown,
}));
// The game the client plays is the lab's: the day a place was shared is read on its rules.
vi.mock("@/sync/active-game-client", async (original) => ({
  ...(await original<typeof import("@/sync/active-game-client")>()),
  getActiveGameStore: () => moved.store,
  // The stream's visit, which brings another player's realm and armies (its effect is the sync's: sync tests hold it).
  startRealmVisit: moved.visit,
}));
vi.mock("@/play/navigation/open-place", async (original) => ({
  ...(await original<typeof import("@/play/navigation/open-place")>()),
  openOnMap: moved.openOnMap,
}));
vi.mock("@/hooks/helpers/use-navigate", async (original) => ({
  ...(await original<typeof import("@/hooks/helpers/use-navigate")>()),
  useSelectArmyOnMap: () => moved.selectArmy,
}));
// Signed in, as the strip reads it.
vi.mock("@/hooks/context/identity-session", async (original) => ({
  ...(await original<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-in", session: { user: { id: "u1", realmsId: "0x7", name: "You" } } }),
}));
// The room is the test's: no connection opens one (the strip's own hook, useGameChat, stays the real one).
vi.mock("@/ui/features/world/containers/hud-chat-window", async (original) => ({
  ...(await original<typeof import("@/ui/features/world/containers/hud-chat-window")>()),
  GameChatConnection: () => null,
}));
// These read places, with no one to mention.
vi.mock("../hooks/use-chat-mentions", () => ({ useChatMentions: () => ({ me: null, choices: [], names: [] }) }));

const { ASPECT_KNIGHT_SKINS, GLOBAL_CHAT_CHANNEL_ID, StructureType, TileOccupier, TroopType } =
  await import("@bibliothecadao/types");
const { default: rowFixture } =
  await import("../../../../../../../../contracts/l3/world-native/schema/fixtures/row-set.json");
const { getBlockTimestamp, getEntityName } = await import("@bibliothecadao/eternum");
const { layOutChatLists } = await import("@/hooks/use-stick-to-latest.test-support");
const { LabGame } = await import("@/testing/frontier/lab-game");
const { wire } = await import("@/testing/frontier/facts");
const { heldSkin } = await import("@/lab/game/held-skin-scenario");
const { useUIStore } = await import("@/hooks/store/use-ui-store");
const { readStructureMeaning, troopSkinMeaning } = await import("@/ui/design-system/domain-icon-meaning");
const { useGameChat } = await import("@/ui/features/world/containers/hud-chat-window");
const { GLOBAL_ROOM } = await import("../model/chat-rooms");
const { useRealtimeChatStore } = await import("../model/store");
const { GameChatMap } = await import("./shared/chat-map");
const { usePlaceReader } = await import("./shared/use-chat-map");
const { RealtimeChatShell } = await import("./realtime-chat-shell");

type Store = import("@bibliothecadao/eternum/game-client").NativeFactStore;

const REALM = 7;
/** An army this map has not loaded, from a client that sent no tile with it. */
const UNSEEN_ARMY = 999;
/** A realm and an army out of this player's view (their map has not loaded them), each sent with its tile. */
const FAR_REALM = 4242;
const FELLOW_REALM = 4343;
const FELLOW_OWNER = { player: "0xfe110", realm: FELLOW_REALM };
const FAR_ARMY = 5150;
const FELLOW_ARMY = 5252;
const FELLOW_ARMY_TILE = { col: 40, row: 12, alt: false };
const FAR_REALM_TILE = { col: 65, row: 4, alt: false };
/** Whose realm they are: the player a visit streams. */
const FAR_OWNER = { player: "0xf0", realm: FAR_REALM };
const FAR_ARMY_TILE = { col: 66, row: 4, alt: true };
/** A camp the store holds whose tile the map does not: a place on no tile. */
const UNPLACED_CAMP = 712;
/** The lab game, as the page plays it (LabGame's setActiveGame). */
const LAB = { chainId: "0x1ab", gameId: 1, name: "Lab" };
const sendWorldMessage = vi.fn(() => Promise.resolve());

/**
 * Global with its places: the lab realm shared today, the same from a closed day, an army since gone, a camp on no
 * tile, the realm as a forged message names it, and the realm's number in another game on this chain and on another.
 */
const installRoom = (realmName: string, realmIcon: string, today: number) => {
  const { actions } = useRealtimeChatStore.getState();
  const place = (
    entityId: number,
    kind: string,
    at: number,
    icon: string,
    name: string,
    game: object = LAB,
    tile?: object,
    owner?: object,
  ) => ({ place: { kind, entityId, game, name, icon, at, ...(tile && { tile }), ...(owner && { owner }) } });
  const said = (id: string, content: string, metadata: object) => ({
    id,
    zoneId: GLOBAL_CHAT_CHANNEL_ID,
    sender: { playerId: "0xa1d", displayName: "Aldric" },
    content,
    createdAt: new Date(Date.UTC(2026, 9, 28, 12, Number(id.slice(1)))).toISOString(),
    metadata,
  });
  useRealtimeChatStore.setState({
    connectionStatus: "connected",
    // The block list as the server answered it: nobody muted.
    blockList: { blocked: [], version: 0 },
    identity: { playerId: "0x7", displayName: "You" },
    joinedZoneIds: [GLOBAL_CHAT_CHANNEL_ID],
    activeZoneId: GLOBAL_CHAT_CHANNEL_ID,
    worldZones: {
      [GLOBAL_CHAT_CHANNEL_ID]: {
        zoneId: GLOBAL_CHAT_CHANNEL_ID,
        messages: [
          said("m1", "meet me at", place(REALM, "structure", today, realmIcon, realmName)),
          said("m2", realmName, place(REALM, "structure", today - 3 * 86_400, realmIcon, realmName)),
          said("m3", "my army", place(UNSEEN_ARMY, "army", today, "knight-t1", "Iron Wardens")),
          said("m4", "the camp", place(UNPLACED_CAMP, "structure", today, "camp", "Gloomsgrasp")),
          // Out of this player's view, each with the tile it stood on: today, and the realm from a closed day.
          said(
            "m12",
            "hold here",
            place(FAR_REALM, "structure", today, realmIcon, "Aunomipen", LAB, FAR_REALM_TILE, FAR_OWNER),
          ),
          said(
            "m13",
            "below",
            place(FAR_ARMY, "army", today, "knight-t1", "Deep Wardens", LAB, FAR_ARMY_TILE, FAR_OWNER),
          ),
          said(
            "m14",
            "back then",
            place(FAR_REALM, "structure", today - 3 * 86_400, realmIcon, "Aunomipen", LAB, FAR_REALM_TILE, FAR_OWNER),
          ),
          said("m15", "visit fellow", place(FELLOW_REALM, "structure", today, realmIcon, "Hope's Realm")),
          // Sent by a client that names and paints the lab realm as another player's camp.
          said("m5", "come home", place(REALM, "structure", today, "camp", "Isolde's Realm")),
          // The realm's number in another game: on this chain, and on another chain.
          said(
            "m6",
            "here",
            place(REALM, "structure", today, "camp", "Moondeep", { ...LAB, gameId: 4, name: "Lab 4" }),
          ),
          said("m7", "there", place(REALM, "structure", today, "camp", "Ashfall", { ...LAB, chainId: "0x2b" })),
        ] as never,
        unreadCount: 0,
        hasMoreHistory: false,
        lastFetchedCursor: null,
        isFetchingHistory: false,
        pendingMessages: [],
      },
    },
    dmThreads: {},
    view: { kind: "room", zoneId: GLOBAL_CHAT_CHANNEL_ID },
    actions: {
      ...actions,
      initializeClient: () => undefined,
      resetClient: () => undefined,
      loadWorldHistory: () => Promise.resolve(),
      sendWorldMessage,
    },
  });
};

const fellowArmyStands = (tile: { col: number; row: number; alt: boolean }) => ({
  model: "TileOccupancy",
  key: `0x147c:${tile.col}:${tile.row}`,
  value: {
    game_id: 1,
    ...tile,
    entity_id: FELLOW_ARMY,
    category: TileOccupier.ExplorerKnightT1,
    is_structure: false,
  },
});

/** The chat strip's line, as the game's chat hook makes it. */
const Strip = () => <p data-strip>{useGameChat(false).stripLine}</p>;

let host: HTMLDivElement;
let root: Root;
let undoLayout: () => void;
let game: { realmName: string; realmIcon: string; store: Store };

const chatPlaces = () => (
  <GameChatMap>
    <RealtimeChatShell rooms={[GLOBAL_ROOM]} />
    <Strip />
  </GameChatMap>
);

const mount = async (mode: "frontier" | "blitz", body: () => ReactNode = chatPlaces) => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <QueryClientProvider client={new QueryClient()}>
          <LabGame
            mode={mode}
            facts={(store) => {
              const realm = store.require("Structure", { game_id: 1, entity_id: REALM });
              const rules = store.require("SliceRules", { game_id: 1 });
              const json = (value: object) =>
                JSON.parse(JSON.stringify(value, (_, field) => (typeof field === "bigint" ? field.toString() : field)));
              return [
                {
                  model: "Structure",
                  key: "0x2c8",
                  value: json({
                    ...realm,
                    entity_id: UNPLACED_CAMP,
                    base: { ...realm.base, category: StructureType.Camp },
                  }),
                },
                {
                  model: "Structure",
                  key: "0x10f7",
                  value: json({
                    ...realm,
                    entity_id: FELLOW_REALM,
                    owner: FELLOW_OWNER.player,
                    metadata: { ...realm.metadata, realm_id: 9 },
                  }),
                },
                {
                  model: "ExplorerTroops",
                  key: "0x147c",
                  value: {
                    game_id: 1,
                    explorer_id: FELLOW_ARMY,
                    owner: FELLOW_REALM,
                    troops: { ...rowFixture.expected.value.troops, category: TroopType.Knight },
                  },
                },
                fellowArmyStands(FELLOW_ARMY_TILE),
                ...(mode === "blitz"
                  ? [
                      { model: "SliceRules", key: "0x100", value: json({ ...rules, day_unit_seconds: 0 }) },
                      {
                        model: "TileOccupancy",
                        key: "0x5171",
                        value: {
                          game_id: 1,
                          col: 20,
                          row: 20,
                          alt: false,
                          entity_id: REALM,
                          category: TileOccupier.RealmRegularLevel1,
                          is_structure: true,
                        },
                      },
                    ]
                  : []),
              ];
            }}
          >
            {(store) => {
              moved.store = store;
              const realm = store.require("Structure", { game_id: 1, entity_id: REALM });
              game = {
                realmName: getEntityName(REALM, store)!,
                realmIcon: readStructureMeaning(store, realm),
                store,
              };
              return body();
            }}
          </LabGame>
        </QueryClientProvider>
      </MemoryRouter>,
    ),
  );
  act(() => installRoom(game.realmName, game.realmIcon, getBlockTimestamp().currentBlockTimestamp));
};

beforeEach(() => {
  undoLayout = layOutChatLists();
  moved.openOnMap.mockClear();
  moved.selectArmy.mockClear();
  moved.visit.mockClear();
  sendWorldMessage.mockClear();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  undoLayout();
  act(() => useUIStore.getState().selectOnMap(null));
  act(() => useUIStore.getState().setMapLayer(false));
});

const chip = (id: string) => host.querySelector<HTMLElement>(`li[data-message-id="${id}"] [data-place]`)!;
const placeButton = () => host.querySelector<HTMLButtonElement>('button[aria-label="Share selected place"]')!;
const type = (text: string) =>
  act(() => {
    const field = host.querySelector<HTMLInputElement>('input[aria-label="Message"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field, text);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
const send = () => act(async () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
/** A message from Aldric, added last to the room. */
const arrives = (id: string, content: string, metadata: object) =>
  act(() =>
    useRealtimeChatStore.setState((state) => {
      const room = state.worldZones[GLOBAL_CHAT_CHANNEL_ID]!;
      const message = {
        id,
        zoneId: GLOBAL_CHAT_CHANNEL_ID,
        sender: { playerId: "0xa1d", displayName: "Aldric" },
        content,
        createdAt: new Date(Date.UTC(2026, 9, 28, 13, Number(id.slice(1)))).toISOString(),
        metadata,
      };
      return { worldZones: { [GLOBAL_CHAT_CHANNEL_ID]: { ...room, messages: [...room.messages, message] as never } } };
    }),
  );

describe("places in chat, in a Frontier game", () => {
  beforeEach(() => mount("frontier"));

  it("draws a place a message carries as its painting and name, after the words, and opens the map on it", () => {
    expect(chip("m1").textContent).toBe(game.realmName);
    expect(chip("m1").getAttribute("data-place-key")).toBe(`0x1ab:1/structure:${REALM}`);
    expect(chip("m1").querySelector("img")).not.toBeNull();
    expect(host.querySelector('li[data-message-id="m1"]')!.textContent).toContain(`meet me at ${game.realmName}`);
    act(() => chip("m1").querySelector("button")!.click());
    expect(moved.openOnMap).toHaveBeenCalledWith(expect.anything(), { kind: "structure", entityId: REALM });
  });

  it("names and paints a place as the map does, whatever the message claims, in the room and on the strip", () => {
    expect(chip("m5").textContent).toBe(game.realmName);
    expect(chip("m5").querySelector("img")!.getAttribute("src")).toBe(
      chip("m1").querySelector("img")!.getAttribute("src"),
    );
    expect(host.querySelector('li[data-message-id="m5"]')!.textContent).not.toContain("Isolde's Realm");
    // The strip reads the room's last message, here a forged one: the chip's name, not the message's.
    arrives("m10", "come home", {
      place: {
        kind: "structure",
        entityId: REALM,
        game: LAB,
        name: "Isolde's Realm",
        icon: "camp",
        at: getBlockTimestamp().currentBlockTimestamp,
      },
    });
    expect(host.querySelector("[data-strip]")!.textContent).toBe(`Aldric: come home ${game.realmName}`);
    expect(chip("m10").textContent).toBe(game.realmName);
  });

  it("draws a place from a closed Frontier day, one gone, and one on no tile inert, saying gone in the chip", () => {
    for (const id of ["m2", "m4", "m14"]) {
      const press = chip(id).querySelector("button")!;
      expect(press.disabled).toBe(true);
      expect(press.textContent).toMatch(/ · gone$/);
      expect(chip(id).hasAttribute("data-gone")).toBe(true);
    }
    // A place sent with no words reads as its name once.
    expect(host.querySelector('li[data-message-id="m2"]')!.textContent).not.toContain(
      `${game.realmName}${game.realmName}`,
    );
  });

  it("reads a place in another game as the message has it, names that game, and opens nothing here", () => {
    for (const [id, name, gameName] of [
      ["m6", "Moondeep", "Lab 4"],
      ["m7", "Ashfall", "Lab"],
    ] as const) {
      // Never the lab realm that has the same number here.
      expect(chip(id).querySelector("button, [role]")?.textContent ?? chip(id).textContent).toContain(name);
      expect(chip(id).textContent).not.toContain(game.realmName);
      // Inert, and the chip itself says why: no line beside it.
      const press = chip(id).querySelector("button")!;
      expect(press.disabled).toBe(true);
      expect(press.textContent).toBe(`${name} · in ${gameName}`);
      expect(chip(id).textContent).toBe(press.textContent);
      expect(chip(id).hasAttribute("data-elsewhere")).toBe(true);
      expect(chip(id).hasAttribute("data-gone")).toBe(false);
      expect(chip(id).getAttribute("data-place-key")).not.toBe(`0x1ab:1/structure:${REALM}`);
      press.click();
    }
    expect(moved.openOnMap).not.toHaveBeenCalled();
  });

  it("shares the place selected on the map, as the map names and paints it, with its game and the words sent", async () => {
    expect(placeButton().disabled).toBe(true);
    act(() => useUIStore.getState().selectOnMap({ kind: "structure", entityId: REALM }));
    expect(placeButton().disabled).toBe(false);
    act(() => placeButton().click());
    expect(host.querySelector("form [data-place]")!.textContent).toBe(game.realmName);
    type("hold here");
    await send();
    expect(sendWorldMessage).toHaveBeenCalledWith(GLOBAL_CHAT_CHANNEL_ID, {
      content: "hold here",
      zoneId: GLOBAL_CHAT_CHANNEL_ID,
      metadata: {
        place: {
          kind: "structure",
          entityId: REALM,
          game: LAB,
          name: game.realmName,
          icon: game.realmIcon,
          at: expect.any(Number),
          // Where it stands and whose it is, for a player whose map has not loaded it.
          tile: { col: expect.any(Number), row: expect.any(Number), alt: false },
          owner: { player: expect.stringMatching(/^0x[0-9a-f]+$/), realm: REALM },
        },
      },
    });
    expect(host.querySelector("form [data-place]")).toBeNull();
  });

  // Playtest 29 October 2026 (B5): another player's realm, out of this one's view, read as gone.
  it("opens a place out of this player's view by visiting its owner, where it stood when shared, never as gone", () => {
    expect(chip("m12").hasAttribute("data-gone")).toBe(false);
    expect(chip("m12").querySelector("button")!.disabled).toBe(false);
    act(() => chip("m12").querySelector("button")!.click());
    // The owner's realm visited, the one way the stream brings it, to open on the realm where it stood: the visit opens
    // it as its rows arrive (realm-visit.test.tsx), so nothing moves here yet.
    expect(moved.visit).toHaveBeenLastCalledWith({
      player: FAR_OWNER.player,
      structureId: FAR_REALM,
      opensOn: { tile: FAR_REALM_TILE, select: { kind: "structure", entityId: FAR_REALM } },
    });
    expect(moved.openOnMap).not.toHaveBeenCalled();

    // An army below: its owner's realm visited, to open on the army's tile with the army selected.
    act(() => chip("m13").querySelector("button")!.click());
    expect(moved.visit).toHaveBeenLastCalledWith({
      player: FAR_OWNER.player,
      structureId: FAR_REALM,
      opensOn: { tile: FAR_ARMY_TILE, select: { kind: "army", entityId: FAR_ARMY, tile: "own" } },
    });
    expect(moved.openOnMap).not.toHaveBeenCalled();

    // One sent with no tile or owner (an older client's) is not known to be gone either: it reads plainly, opens nothing.
    expect(chip("m3").hasAttribute("data-gone")).toBe(false);
    expect(chip("m3").textContent).toBe("Iron Wardens");
    expect(chip("m3").querySelector("button")!.disabled).toBe(true);
  });

  it("starts a realm visit for another player's realm already loaded in the store", () => {
    expect(chip("m15").hasAttribute("data-gone")).toBe(false);
    expect(chip("m15").querySelector("button")!.disabled).toBe(false);
    act(() => chip("m15").querySelector("button")!.click());
    expect(moved.visit).toHaveBeenLastCalledWith({
      player: FELLOW_OWNER.player,
      structureId: FELLOW_REALM,
      opensOn: {
        tile: { col: expect.any(Number), row: expect.any(Number), alt: false },
        select: { kind: "structure", entityId: FELLOW_REALM },
      },
    });
    expect(moved.openOnMap).not.toHaveBeenCalled();
  });

  it("sends a place alone, with no words, as its name", async () => {
    act(() => useUIStore.getState().selectOnMap({ kind: "structure", entityId: REALM }));
    act(() => placeButton().click());
    await send();
    expect(sendWorldMessage).toHaveBeenCalledWith(
      GLOBAL_CHAT_CHANNEL_ID,
      expect.objectContaining({ content: game.realmName }),
    );
  });

  it("takes the place off with its cross", async () => {
    act(() => useUIStore.getState().selectOnMap({ kind: "structure", entityId: REALM }));
    act(() => placeButton().click());
    act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Remove place"]')!.click());
    type("no place");
    await send();
    expect(sendWorldMessage).toHaveBeenCalledWith(GLOBAL_CHAT_CHANNEL_ID, {
      content: "no place",
      zoneId: GLOBAL_CHAT_CHANNEL_ID,
    });
  });

  it("offers no place for a bare tile", () => {
    act(() => useUIStore.getState().selectOnMap({ kind: "hex", hex: { col: 1, row: 1 } }));
    expect(placeButton().disabled).toBe(true);
  });
});

describe("another player's army shared in chat, in a Frontier game", () => {
  const read = { open: null as (() => void) | null, icon: "", draws: 0 };
  const shared = { place: null as unknown };
  const FellowArmyChip = () => {
    shared.place ??= {
      kind: "army",
      entityId: FELLOW_ARMY,
      game: LAB,
      name: "Hope's Wardens",
      icon: "knight-t1",
      at: getBlockTimestamp().currentBlockTimestamp,
    };
    const { open, icon } = usePlaceReader(shared.place as never);
    Object.assign(read, { open, icon });
    read.draws += 1;
    return null;
  };
  const opensOnArmy = (tile: { col: number; row: number; alt: boolean }) => ({
    player: FELLOW_OWNER.player,
    structureId: FELLOW_REALM,
    opensOn: { tile, select: { kind: "army", entityId: FELLOW_ARMY, tile: "own" } },
  });

  const chip = <FellowArmyChip />;

  beforeEach(() => mount("frontier", () => chip));

  it("draws the army in its Aspect's skin as soon as its owner holds it", () => {
    act(() =>
      game.store.applyFacts([
        { model: "HomeAspect", key: "0x5c11", value: wire({ game_id: 1, home: FELLOW_REALM, aspect: 2 }) },
      ]),
    );
    expect(read.icon).not.toBe(troopSkinMeaning(ASPECT_KNIGHT_SKINS[2]));
    act(() => game.store.applyFacts([heldSkin(BigInt(FELLOW_OWNER.player), ASPECT_KNIGHT_SKINS[2].skin)]));
    expect(read.icon).toBe(troopSkinMeaning(ASPECT_KNIGHT_SKINS[2]));
  });

  it("opens by visiting its owner where the army stands now, after each move, and draws not again for a far tile", () => {
    act(() => read.open!());
    expect(moved.visit).toHaveBeenLastCalledWith(opensOnArmy(FELLOW_ARMY_TILE));

    let stands = FELLOW_ARMY_TILE;
    for (const marched of [
      { col: 41, row: 12, alt: false },
      { col: 42, row: 12, alt: false },
    ]) {
      const from = stands;
      act(() =>
        game.store.applyFacts([{ ...fellowArmyStands(from), value: null }, fellowArmyStands(marched)] as never),
      );
      stands = marched;
      act(() => read.open!());
      expect(moved.visit).toHaveBeenLastCalledWith(opensOnArmy(marched));
    }

    const drawn = read.draws;
    act(() =>
      game.store.applyFacts([
        { model: "TileOccupancy", key: "0x147d", value: { ...fellowArmyStands(stands).value, col: 90, entity_id: 9 } },
      ] as never),
    );
    expect(read.draws).toBe(drawn);
  });
});

describe("places in chat, in a game with one map all game (Blitz)", () => {
  beforeEach(() => mount("blitz"));

  it("opens a place shared days ago: the map is the same", () => {
    expect(chip("m2").hasAttribute("data-gone")).toBe(false);
    expect(chip("m2").querySelector("button")!.disabled).toBe(false);
    act(() => chip("m2").querySelector("button")!.click());
    expect(moved.openOnMap).toHaveBeenCalledWith(expect.anything(), { kind: "structure", entityId: REALM });
  });

  it("still opens nothing for the same number in another game", () => {
    chip("m6").querySelector("button")?.click();
    chip("m7").querySelector("button")?.click();
    expect(moved.openOnMap).not.toHaveBeenCalled();
  });
});
