import { armyFaceMeaning } from "@/ui/design-system/army-face";
import { iconUrl } from "@/ui/design-system/icon-meaning";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { HudHeaderLayout } from "@/ui/features/world/containers/top-header/hud-header-layout";
import { MatchSheetSlot } from "@/ui/layouts/match-sheet-slot";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getBlockTimestamp, getEntityName } from "@bibliothecadao/eternum";
import type { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import {
  type AspectId,
  ASPECT_KNIGHT_SKINS,
  aspectChatRoom,
  aspectName,
  GLOBAL_CHAT_CHANNEL_ID,
  ordersOfAspect,
  StructureType,
  TileOccupier,
  TroopType,
} from "@bibliothecadao/types";
import { realmsAccountAddress } from "@realms-world/identity/account";
import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useUIStore } from "@/hooks/store/use-ui-store";
import { heldSkin } from "@/lab/game/held-skin-scenario";
import { GUARDIAN_QUERY } from "@/shell/herald";
import { LAB_GUARDIAN } from "@/shell/lab/app-lab-fixtures";
import { disposeGameSyncSession, installActiveGameClient } from "@/sync/active-game-client";
import { ALDRIC, CORWIN, openChatServer, said } from "@/testing/chat-server";
import { chatActions, readChat } from "@/testing/chat-window-page";
import { LabGame } from "@/testing/frontier/lab-game";
import { picturesInFramePlace, standGameInterfaceInTestPage } from "@/testing/game-interface";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press } from "@/testing/launcher-page";
import { ChatConnection } from "@/shell/chat/app-chat";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { words } from "@/ui/design-system/kit/words";
import { usePlaceReader } from "@/ui/features/social/realtime-chat/hooks/chat-map";
import { useRealtimeChatStore } from "@/ui/features/social/realtime-chat/model/store";

import rowFixture from "../../../../../contracts/l3/world-native/schema/fixtures/row-set.json";

import { ChatCorner } from "./chat-corner";
import { MatchChat } from "./match-chat";

const visits = vi.hoisted(() => vi.fn());
vi.mock("@/sync/active-game-client", async (original) => ({
  ...(await original<typeof import("@/sync/active-game-client")>()),
  startRealmVisit: visits,
}));

const REALM = 7;
const ALDRIC_REALM = 77;
const FAR_REALM = 4242;
const GONE_CAMP = 712;
const ALDRIC_ARMY = 5252;
const ALDRIC_ASPECT: AspectId = 1;
const DAY = 86_400;
const LAB = { chainId: "0x1ab", gameId: 1, name: "Lab" };
const FAR = { tile: { col: 65, row: 4, alt: false }, owner: { player: "0xf0", realm: FAR_REALM } };
const ALDRICS = [ALDRIC, "Aldric"] as const;
const CORWINS = [CORWIN, "Corwin"] as const;
const TEAM_ROOM = aspectChatRoom(LAB.chainId, 1, ALDRIC_ASPECT);
const toTeam = (id: string, content: string, minute: number) =>
  said(id, CORWINS, content, minute, undefined, TEAM_ROOM);
const FIELD = `${words.chat.message} ${words.chat.globalRoom}`;
const HELLO = said("m1", ALDRICS, "gg on the spire", 1);

let server: ReturnType<typeof openChatServer>;
let player: ReturnType<typeof signInTestPlayer>;
let store: NativeFactStore;

const wired = (value: object) =>
  JSON.parse(JSON.stringify(value, (_, field) => (typeof field === "bigint" ? field.toString() : field)));
const aldricsAccount = () => realmsAccountAddress(ALDRIC, LAB_GUARDIAN.accountClassHash, LAB_GUARDIAN.approver);
const otherRealms = (facts: NativeFactStore) => {
  const realm = facts.require("Structure", { game_id: 1, entity_id: REALM });
  const aldrics = {
    ...realm,
    entity_id: ALDRIC_REALM,
    owner: aldricsAccount(),
    metadata: { ...realm.metadata, realm_id: 2, order: ordersOfAspect(ALDRIC_ASPECT)[0]!.orderId },
  };
  const camp = { ...realm, entity_id: GONE_CAMP, base: { ...realm.base, category: StructureType.Camp } };
  return [
    { model: "Structure", key: "0x2ad", value: wired(aldrics) },
    { model: "Structure", key: "0x2c8", value: wired(camp) },
    { model: "HomeAspect", key: "0x2ae", value: { game_id: 1, home: ALDRIC_REALM, aspect: ALDRIC_ASPECT } },
    {
      model: "ExplorerTroops",
      key: "0x147c",
      value: {
        game_id: 1,
        explorer_id: ALDRIC_ARMY,
        owner: ALDRIC_REALM,
        troops: { ...rowFixture.expected.value.troops, category: TroopType.Knight },
      },
    },
    {
      model: "TileOccupancy",
      key: "0x147c",
      value: {
        game_id: 1,
        col: 40,
        row: 12,
        alt: false,
        entity_id: ALDRIC_ARMY,
        category: TileOccupier.ExplorerKnightT1,
        is_structure: false,
      },
    },
  ];
};

const Match = ({ docked }: { docked: boolean }) => {
  useKeyboardInset();
  const [open, setOpen] = useState(false);
  const chat = <MatchChat open={open} onOpenChange={setOpen} />;
  return docked ? (
    <>
      <ChatCorner open={open} />
      {chat}
    </>
  ) : (
    <MatchSheetSlot>
      {chat}
      <HudHeaderLayout
        lane="portrait"
        identity={null}
        clock={null}
        stock={null}
        viewControls={null}
        attention={null}
        settings={null}
      />
      <button type="button" onClick={() => setOpen(true)}>
        tab
      </button>
    </MatchSheetSlot>
  );
};

const enterMatch = async (width: 390 | 1440, connected = true, beside: ReactNode = null) => {
  const queries = new QueryClient();
  queries.setQueryData(GUARDIAN_QUERY.queryKey, LAB_GUARDIAN);
  window.history.replaceState(null, "", "/g/0x1ab9/1/map?col=1&row=1");
  standGameInterfaceInTestPage();
  await openLauncherPage(
    {
      "*": (
        <QueryClientProvider client={queries}>
          <ChatConnection />
          <LabGame mode="frontier" facts={otherRealms}>
            {(facts) => {
              store = facts;
              return (
                <>
                  <Match docked={width === 1440} />
                  {beside}
                </>
              );
            }}
          </LabGame>
        </QueryClientProvider>
      ),
    },
    { at: "/g/0x1ab9/1/map", width, land: false },
  );
  installActiveGameClient({ setup: { store }, connect: () => {}, dispose: () => {} } as never);
  if (connected) await server.connect();
};

beforeEach(() => {
  server = openChatServer();
  server.room = () => ({ messages: [HELLO], nextCursor: null });
  player = signInTestPlayer();
  visits.mockClear();
});
afterEach(async () => {
  await leaveLauncherPages();
  disposeGameSyncSession();
  window.history.replaceState(null, "", "/");
  player.leave();
  server.close();
  await act(async () => useUIStore.getState().selectOnMap(null));
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const page = () => document.body;
const strip = () => page().querySelector<HTMLButtonElement>("[data-chat-strip]")!;
const pane = () => page().querySelector<HTMLElement>("[data-chat-pane]");
const chat = readChat(pane);
const field = () => page().querySelector<HTMLInputElement>(`input[aria-label="${FIELD}"]`)!;
const openStrip = () => act(async () => strip().click());
const closeChat = openStrip;
const type = (value: string) =>
  act(async () => {
    field().value = value;
    field().setSelectionRange(value.length, value.length);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
const key = (target: EventTarget, pressed: string) =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key: pressed, bubbles: true, cancelable: true }));
  });

describe("the strip on a computer", () => {
  it("shows the last message with chat closed, asks for no line the join brought, and opens and closes the panel", async () => {
    await enterMatch(1440);
    expect(picturesInFramePlace("chat", { phone: false })).toContain(iconUrl("chat"));
    const reads = () => server.asked.filter(({ path }) => path === "/api/chat/world").length;
    expect(strip().textContent).toBe(`Aldric:${HELLO.content}`);
    expect([pane(), reads()]).toEqual([null, 0]);
    await openStrip();
    expect([chat.lineIds(), reads()]).toEqual([["m1"], 0]);
    expect(strip().textContent).toBe(`Aldric:${HELLO.content}`);
    expect(buttonSaying(pane()!, words.close)).toBeDefined();
    expect(strip().getAttribute("aria-label")).toBe(words.chatWord);
    await closeChat();
    expect([pane(), strip().textContent]).toEqual([null, `Aldric:${HELLO.content}`]);
  });

  it("counts the lines written to the player's team with chat closed, and none of Global's", async () => {
    server.teamRooms = [TEAM_ROOM];
    await enterMatch(1440);
    const unread = (count: number) =>
      page().querySelector(`[aria-label="${words.unreadChatMessages(count)}"]`)?.textContent;
    await server.says(said("m2", CORWINS, "still there", 2));
    expect(unread(1)).toBeUndefined();
    await server.says(toTeam("m3", "hold the river", 3), toTeam("m4", "I come", 4));
    expect(strip().textContent).toBe("Corwin:I come");
    expect(unread(2)).toBe("2");
    await openStrip();
    await closeChat();
    expect([unread(1), unread(2)]).toEqual([undefined, undefined]);
  });

  it("counts on a tab what the Chat button counts: the Faction's room and Messages, never Global", async () => {
    server.teamRooms = [TEAM_ROOM];
    await enterMatch(1440);
    await openStrip();
    await act(async () => useRealtimeChatStore.getState().actions.showMessages());
    await server.says(said("m2", CORWINS, "still there", 2), toTeam("m3", "hold the river", 3));
    const zones = useRealtimeChatStore.getState().worldZones;
    expect([zones[GLOBAL_CHAT_CHANNEL_ID]!.unreadCount, zones[TEAM_ROOM]!.unreadCount]).toEqual([1, 1]);
    const tabs = chat.tabs();
    expect(tabs).toHaveLength(3);
    expect(tabs).toContain(words.chat.globalRoom);
    expect(tabs).toContain(words.chat.messages);
    expect(tabs.filter((tab) => tab?.endsWith("1"))).toHaveLength(1);
  });

  it("skips a muted player's words, never the room's last from another", async () => {
    server.blocks([CORWIN]);
    await enterMatch(1440);
    await server.says(said("m2", CORWINS, "still there", 2));
    expect(strip().textContent).toBe(`Aldric:${HELLO.content}`);
  });

  it("says the room is loading until it is read, then that it is empty", async () => {
    server.room = () => ({ messages: [], nextCursor: null });
    await enterMatch(1440, false);
    expect(strip().textContent).toBe(words.chat.loadingChat);
    await server.connect();
    expect(strip().textContent).toBe(words.chat.noMessages);
  });

  it("keeps the player in Global, their words with them, when the Faction's room comes behind it", async () => {
    server.teamRooms = [TEAM_ROOM];
    await enterMatch(1440, false);
    await server.join([GLOBAL_CHAT_CHANNEL_ID]);
    await openStrip();
    await type("hold on");
    await server.greet();
    expect(field().value).toBe("hold on");
    expect(chat.lineIds()).toEqual(["m1"]);
  });

  it("stays in Global, opened before any answer, when the Faction's room is known before Global's lines", async () => {
    server.teamRooms = [TEAM_ROOM];
    await enterMatch(1440, false);
    await openStrip();
    await server.greet();
    await server.join([GLOBAL_CHAT_CHANNEL_ID]);
    expect([field() !== null, chat.lineIds()]).toEqual([true, ["m1"]]);
  });

  it("opens the Faction's room an alert asked for, though Global's lines come first", async () => {
    server.teamRooms = [TEAM_ROOM];
    await enterMatch(1440, false);
    await act(async () => useRealtimeChatStore.getState().actions.openAlert({ room: TEAM_ROOM }));
    await server.join([GLOBAL_CHAT_CHANNEL_ID]);
    await server.greet();
    server.room = () => ({ messages: [toTeam("m2", "hold the river", 2)], nextCursor: null });
    await server.join([TEAM_ROOM]);
    expect(chat.lineIds()).toEqual(["m2"]);
  });

  it("shows Global's last message until the Faction's room has its own", async () => {
    server.teamRooms = [TEAM_ROOM];
    await enterMatch(1440, false);
    await server.join([GLOBAL_CHAT_CHANNEL_ID]);
    await server.greet();
    expect(strip().textContent).toBe(`Aldric:${HELLO.content}`);
    server.room = () => ({ messages: [toTeam("m2", "hold the river", 2)], nextCursor: null });
    await server.join([TEAM_ROOM]);
    expect(strip().textContent).toBe("Corwin:hold the river");
  });

  it("shows Global before the inbox has answered, and lets the player write in it", async () => {
    await enterMatch(1440, false);
    await server.join();
    expect(strip().textContent).toBe(`Aldric:${HELLO.content}`);
    await openStrip();
    await type("on my way");
    await press(pane()!, words.chat.send);
    expect(server.published()).toEqual([{ content: "on my way", zoneId: GLOBAL_CHAT_CHANNEL_ID }]);
  });
});

describe("the panel on a computer", () => {
  it("opens on Enter with the field ready, and closes on Escape", async () => {
    await enterMatch(1440);
    await key(document.body, "Enter");
    expect(document.activeElement).toBe(field());
    await key(field(), "Escape");
    expect(pane()).toBeNull();
  });

  it("keeps a half-written message while chat is closed, and none once it is sent", async () => {
    await enterMatch(1440);
    await openStrip();
    await type("hold the pa");
    await closeChat();
    await openStrip();
    expect(field().value).toBe("hold the pa");
    await press(pane()!, words.chat.send);
    await closeChat();
    await openStrip();
    expect(field().value).toBe("");
  });

  it("leaves an Enter that a preview's verb took, and one pressed on a control", async () => {
    await enterMatch(1440);
    const taken = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    taken.preventDefault();
    await act(async () => void document.body.dispatchEvent(taken));
    expect(pane()).toBeNull();
    const elsewhere = document.createElement("input");
    page().append(elsewhere);
    await key(elsewhere, "Enter");
    elsewhere.remove();
    expect(pane()).toBeNull();
  });

  it("keeps chat during a map drag and dismisses it on a map tap", async () => {
    await enterMatch(1440);
    await openStrip();
    const map = document.createElement("canvas");
    page().append(map);
    const pointer = (kind: string, clientX: number, clientY: number) =>
      act(async () => {
        map.dispatchEvent(new PointerEvent(kind, { bubbles: true, pointerId: 1, isPrimary: true, clientX, clientY }));
      });
    const travel = async (...points: (readonly [number, number])[]) => {
      await pointer("pointerdown", ...points[0]!);
      for (const point of points) await pointer("pointermove", ...point);
      await pointer("pointerup", ...points.at(-1)!);
    };
    await travel([400, 300], [660, 480]);
    await travel([400, 300], [500, 300], [402, 301]);
    expect(chat.lineIds()).toEqual(["m1"]);
    await travel([400, 300], [403, 302]);
    expect(pane()).toBeNull();
    map.remove();
  });
});

it("asks a signed-out player to sign in from the strip, and opens no chat", async () => {
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  await enterMatch(1440, false);
  expect(strip().textContent).toBe(words.chat.signInToChat);
  await openStrip();
  expect(pane()).toBeNull();
});

it("takes the strip away while the keyboard is up, whatever is typed into, and brings it back", async () => {
  const visual = Object.assign(new EventTarget(), { height: 900, offsetTop: 0, scale: 1 });
  vi.stubGlobal("visualViewport", visual);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(900);
  await enterMatch(1440, true, <input aria-label="elsewhere" />);
  const raise = (keyboard: number) =>
    act(async () => {
      visual.height = 900 - keyboard;
      visual.dispatchEvent(new Event("resize"));
    });
  await act(async () => page().querySelector<HTMLInputElement>('[aria-label="elsewhere"]')!.focus());
  expect(strip()).not.toBeNull();
  await raise(400);
  expect(strip()).toBeNull();
  await raise(0);
  expect(strip()).not.toBeNull();
  await openStrip();
  await act(async () => field().focus());
  await raise(400);
  expect([pane() !== null, strip()]).toEqual([true, null]);
  await raise(0);
  expect([pane() !== null, strip() !== null]).toEqual([true, true]);
});

it("opens as a window on a phone, with no strip, and leaves the keyboard down until the field is touched", async () => {
  const visual = Object.assign(new EventTarget(), { height: 844, offsetTop: 0, scale: 1 });
  vi.stubGlobal("visualViewport", visual);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(844);
  await enterMatch(390);
  expect(strip()).toBeNull();
  const header = page().querySelector<HTMLElement>(`header[aria-label="${words.hud.gameControls}"]`)!;
  expect(header.hidden).toBe(false);
  await press(page(), "tab");
  expect(chat.lineIds()).toEqual(["m1"]);
  expect(document.activeElement).not.toBe(field());
  expect(header.hidden).toBe(true);
  await act(async () => {
    field().focus();
    visual.height -= 336;
    visual.dispatchEvent(new Event("resize"));
  });
  await type("on my way");
  await press(pane()!, words.chat.send);
  expect(server.published()).toEqual([{ content: "on my way", zoneId: GLOBAL_CHAT_CHANNEL_ID }]);
  expect(field().value).toBe("");
  await press(page(), words.close);
  expect(pane()).toBeNull();
  expect(header.hidden).toBe(false);
});

describe("places and players of the game", () => {
  const today = () => getBlockTimestamp().currentBlockTimestamp;
  const place = (entityId: number, more: object = {}) => ({
    place: { kind: "structure", entityId, game: LAB, name: "Isolde's Realm", icon: "camp", at: today(), ...more },
  });
  const realmName = () => getEntityName(REALM, store)!;
  const enterWith = async (...sent: (readonly [string, object])[]) => {
    await enterMatch(1440);
    await openStrip();
    await server.says(...sent.map(([id, metadata], i) => said(id, ALDRICS, `see ${id}`, 10 + i, metadata)));
  };
  const seen = (id: string) => [chat.chip(id).textContent, chat.chip(id).disabled];

  it("names a shared place as the map does, whatever the message claims, and opens the map on it", async () => {
    await enterWith(["p1", place(REALM)]);
    expect(seen("p1")).toEqual([realmName(), false]);
    expect(chat.chip("p1").getAttribute("data-place-key")).toBe(`0x1ab:1/structure:${REALM}`);
    await act(async () => chat.chip("p1").click());
    expect(useUIStore.getState().mapSelection).toMatchObject({ kind: "structure", entityId: REALM });
    await closeChat();
    expect(strip().textContent).toBe(`Aldric:see p1 ${realmName()}`);
  });

  it("draws a shared army in its Aspect's skin as soon as its owner holds it", async () => {
    const army = place(ALDRIC_ARMY, { kind: "army", name: "Aldric's Wardens" });
    const ArmyIcon = () => <i data-army-icon="">{usePlaceReader()(army.place as never).icon}</i>;
    await enterMatch(1440, true, <ArmyIcon />);
    await server.says(said("p1", ALDRICS, "hold here", 10, army));
    const icon = () => page().querySelector("[data-army-icon]")!.textContent;
    const skin = ASPECT_KNIGHT_SKINS[ALDRIC_ASPECT];
    const { order } = store.require("Structure", { game_id: 1, entity_id: ALDRIC_REALM }).metadata;
    const knights = { troop: skin.troop, order, aspect: ALDRIC_ASPECT };
    expect(icon()).toBe(armyFaceMeaning({ ...knights, skin: undefined }));
    await act(async () => void store.applyFacts([heldSkin(BigInt(aldricsAccount()), skin.skin)]));
    expect(icon()).toBe(armyFaceMeaning({ ...knights, skin }));
  });

  it("says a place is gone from a closed day or off the map, and which other game one stands in", async () => {
    await enterWith(
      ["p1", place(REALM, { at: today() - 3 * DAY })],
      ["p2", place(GONE_CAMP)],
      ["p3", place(REALM, { game: { ...LAB, gameId: 4, name: "Lab 4" }, name: "Moondeep" })],
    );
    for (const id of ["p1", "p2"]) {
      expect(chat.chip(id).disabled).toBe(true);
      expect(chat.message(id).textContent).toContain(words.chat.placeGone);
    }
    expect(seen("p3")).toEqual(["Moondeep", true]);
    expect(chat.chip("p3").hasAttribute("data-elsewhere")).toBe(true);
    expect(chat.message("p3").textContent).toContain(`${words.chat.inGame} Lab 4`);
  });

  it("opens a place out of view by visiting its owner where it stood, and never calls it gone", async () => {
    await enterWith(["p1", place(FAR_REALM, FAR)], ["p2", place(FAR_REALM, { at: today() - 1 })]);
    await act(async () => chat.chip("p1").click());
    expect(visits.mock.calls).toEqual([
      [
        {
          player: FAR.owner.player,
          structureId: FAR_REALM,
          opensOn: { tile: FAR.tile, select: { kind: "structure", entityId: FAR_REALM } },
        },
      ],
    ]);
    expect(seen("p2")).toEqual(["Isolde's Realm", true]);
    expect(chat.message("p2").textContent).not.toContain(words.chat.placeGone);
  });

  it("shares what is selected on the map, with words or alone, until its cross takes it off", async () => {
    await enterMatch(1440);
    await openStrip();
    const share = () => buttonSaying(pane()!, words.chat.sharePlace)!;
    expect(share().disabled).toBe(true);
    await act(async () => useUIStore.getState().selectOnMap({ kind: "structure", entityId: REALM }));
    await act(async () => share().click());
    await press(pane()!, words.chat.removePlace);
    await type("no place");
    await press(pane()!, words.chat.send);
    await act(async () => share().click());
    await press(pane()!, words.chat.send);
    await act(async () => share().click());
    await type("hold here");
    await press(pane()!, words.chat.send);
    const shared = {
      place: { kind: "structure", entityId: REALM, game: LAB, name: realmName(), owner: { realm: REALM } },
    };
    expect(server.published()).toMatchObject([
      { content: "no place" },
      { content: realmName(), metadata: shared },
      { content: "hold here", metadata: shared },
    ]);
    expect(server.published()[0]).not.toHaveProperty("metadata.place");
    expect(buttonSaying(pane()!, words.chat.removePlace)).toBeUndefined();
  });

  it("offers nothing to share for a bare tile", async () => {
    await enterMatch(1440);
    await openStrip();
    await act(async () => useUIStore.getState().selectOnMap({ kind: "hex", hex: { col: 1, row: 1 } }));
    expect(buttonSaying(pane()!, words.chat.sharePlace)!.disabled).toBe(true);
  });

  it("marks a player's Aspect beside their name, and offers their realm under their message", async () => {
    await enterMatch(1440);
    await openStrip();
    await server.says(said("m2", CORWINS, "no realm here", 2));
    const bearsAspect = (id: string) => chat.message(id).textContent!.includes(aspectName(1));
    expect([bearsAspect("m1"), bearsAspect("m2")]).toEqual([true, false]);
    await chat.openMessage("m1");
    expect(chat.chip("m1").textContent).toBe(getEntityName(ALDRIC_REALM, store));
    await act(async () => chat.chip("m1").click());
    expect(visits.mock.calls[0]![0]).toMatchObject({ structureId: ALDRIC_REALM });
    await chat.openMessage("m2");
    expect(chat.chip("m2")).toBeNull();
  });

  it("keeps the room it was on when chat closes and opens again", async () => {
    await enterMatch(1440);
    await openStrip();
    await act(async () => chatActions().showMessages());
    await closeChat();
    await openStrip();
    expect(pane()!.querySelector('[role="tab"][aria-selected="true"]')!.textContent).toBe(words.chat.messages);
  });
});
