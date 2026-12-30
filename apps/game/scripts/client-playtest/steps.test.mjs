import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import PHONE_GRAPHICS_BUDGET from "../../src/three/phone-graphics-budget.json" with { type: "json" };
import { describe, expect, it, vi } from "vitest";

import { WORLDMAP_CAMERA_ZOOM } from "../../src/three/scenes/worldmap-camera-view-profile";
import { ARMY_PLATE_HEIGHT } from "../../src/three/constants/army-constants";
import { ARMY_LABEL_POINT } from "./plates.mjs";
import { wordAt, wordTemplateAt } from "../words-table.mjs";
import { aspects, layerName, ordersOfAspect } from "@bibliothecadao/types";
import { MAP_LEAST_SHARE } from "./hud-layout.mjs";
import { setViewport } from "./browser-session.mjs";
import { HUD_MAP_LEAST_SHARE } from "../../src/tokens";
import { words } from "../../src/ui/design-system/kit/words";
import { OPEN_PLACE } from "./player-entry.mjs";
import { STEP_SETS } from "./steps.mjs";
import {
  armyOffers,
  LAB_SPIRE,
  CLOSEST_CAMERA_DISTANCE,
  FARTHEST_CAMERA_DISTANCE,
  wheelIntoView,
} from "./steps/shared.mjs";
import {
  faultAsTheScreenLifted,
  faultInWhatAPhoneHolds,
  faultOnTheWayIn,
  leftForHome,
  openedTheFarPlace,
} from "./steps/lab.mjs";
import { equipSegments, SPECTATOR_STEPS } from "./steps/play.mjs";

const onTheMap = {
  scene: "map",
  rendered: "map",
  drawnMsAgo: 16,
  place: "Map",
  playable: true,
  dialogs: [],
  pressed: [],
};
const verifyOf = (name) => SPECTATOR_STEPS.find((step) => step.name === name).verify;

describe("the army's way down", () => {
  const offers = (warning, layer = 2) => {
    const state = { army: "1,498 Knights", wayDown: layerName(layer), warning };
    return armyOffers(layerName(2))({ played: { state } }).status;
  };

  it("passes the next layer with the word that the army cannot come back up, and nothing else", () => {
    expect(offers(words.spire.cannotComeBack)).toBe("completed");
    expect(offers(words.spire.cannotComeBack, 1)).not.toBe("completed");
    for (const warning of ["", null]) expect(offers(warning)).not.toBe("completed");
  });
});

// Playtest 29 October 2026 (B5): a realm and an army out of the player's view, opened from their messages and left.
describe("the far place's steps", () => {
  const onMap = {
    scene: "map",
    rendered: "map",
    drawnMsAgo: 16,
    place: "Map",
    playable: true,
    dialogs: [],
    pressed: [],
  };
  const own = { actor: "0x111", visit: null, structures: [7], armies: [201] };
  const visit = { actor: "0x111", visit: "0x222", structures: [7, 8], armies: [201, 211] };
  const realmOpened = { structure: { id: 8 }, army: null, hex: { col: 750, row: 50 }, camera: { col: 750, row: 50 } };
  const armyOpened = {
    structure: null,
    army: { id: 211, hex: { col: 752, row: 50 } },
    hex: null,
    camera: { col: 752, row: 50 },
  };
  const played = (scopes, selection) => ({
    before: {
      chip: true,
      scopes: [own],
      selection: { structure: null, army: null, hex: null, camera: { col: 650, row: 50 } },
    },
    after: { chip: false, scopes, selection },
  });
  const realm = openedTheFarPlace("structure");
  const army = openedTheFarPlace("army");

  it("completes when a visit brought the place and the map selected it where it stands, the camera on it", () => {
    expect(realm({ seen: onMap, played: played([own, visit], realmOpened) }).status).toBe("completed");
    expect(army({ seen: onMap, played: played([own, visit], armyOpened) }).status).toBe("completed");
    // A phone's visit banner stands in its place bar: nothing lit, the map still drawn.
    expect(realm({ seen: { ...onMap, place: null }, played: played([own, visit], realmOpened) }).status).toBe(
      "completed",
    );
    expect(realm({ seen: { ...onMap, rendered: "hex" }, played: played([own, visit], realmOpened) }).status).toBe(
      "failed",
    );
  });

  it("fails when no visit brought it, when it is not selected, or stands nowhere, or the camera is elsewhere", () => {
    expect(realm({ seen: onMap, played: played([own], realmOpened) }).reason).toBe(
      "no visit brought the place into the stream",
    );
    expect(realm({ seen: onMap, played: played([own, visit], { ...realmOpened, structure: null }) }).reason).toBe(
      "the structure was not selected",
    );
    expect(
      army({ seen: onMap, played: played([own, visit], { ...armyOpened, army: { id: 211, hex: null } }) }).reason,
    ).toBe("the selected army stands nowhere on the map");
    expect(
      realm({ seen: onMap, played: played([own, visit], { ...realmOpened, camera: { col: 650, row: 50 } }) }).reason,
    ).toBe("the camera is not on the structure");
  });

  it("judges by the scope at the press: a visit left before it does not count, nor one served before it", () => {
    const afterAVisit = {
      before: { chip: true, scopes: [own, visit, own], selection: {} },
      after: { chip: false, scopes: [own, visit, own, visit], selection: armyOpened },
    };
    expect(army({ seen: onMap, played: afterAVisit }).status).toBe("completed");
    const nothingNew = { ...afterAVisit, after: { ...afterAVisit.after, scopes: [own, visit, own] } };
    expect(army({ seen: onMap, played: nothingNew }).reason).toBe("no visit brought the place into the stream");
  });

  it("is blocked when the place was in view already, and fails with nothing to press", () => {
    const inView = { ...played([visit, visit], realmOpened), before: { chip: true, scopes: [visit] } };
    expect(realm({ seen: onMap, played: inView }).status).toBe("blocked");
    expect(realm({ seen: onMap, played: { before: { chip: false, scopes: [own] }, after: null } }).reason).toBe(
      "the message's place was not there to press",
    );
  });

  it("leaves for home only once the stream has left the visit and dropped what it brought", () => {
    expect(leftForHome({ seen: onMap, played: { scopes: [own, visit] } }).reason).toBe(
      "the stream still follows the visit",
    );
    expect(leftForHome({ seen: onMap, played: { scopes: [own, visit, { ...own, armies: [201, 211] }] } }).reason).toBe(
      "the visited realm or its army stayed in the stream",
    );
    // The stream back on the player's own scope, the rest is the visit steps' own homecoming (homeAgain).
    expect(leftForHome({ seen: onMap, played: { scopes: [own, visit, own] } }).reason).toBe(
      "Leave did not bring the player's realm back",
    );
  });
});

describe("the zoom step", () => {
  const verify = verifyOf("zoom");

  it("completes when the camera distance grew from where it was, then shrank", () => {
    expect(verify({ seen: onTheMap, played: { before: 20, zoomedOut: 45, zoomedIn: 11.86 } }).status).toBe("completed");
  });

  it("fails a zoom out that did nothing, even when the zoom in moved", () => {
    expect(verify({ seen: onTheMap, played: { before: 20, zoomedOut: 20, zoomedIn: 10 } }).status).toBe("failed");
  });

  it("fails when the starting distance was never read", () => {
    expect(verify({ seen: onTheMap, played: { before: null, zoomedOut: 45, zoomedIn: 11 } }).status).toBe("failed");
  });

  it("fails off the map, whatever the distances", () => {
    const onTheRealm = { ...onTheMap, scene: "hex", rendered: "hex", place: "Realm" };
    expect(verify({ seen: onTheRealm, played: { before: 20, zoomedOut: 45, zoomedIn: 11 } }).status).toBe("failed");
  });
});

describe("the pan step", () => {
  const play = SPECTATOR_STEPS.find((step) => step.name === "pan").play;

  it("ends only once the page has let go of its keys, however long a busy page held them", async () => {
    const sent = [];
    let readsWhilePanning = 3;
    const browser = {
      run: (command) => sent.push(command.join(" ")),
      read: (expression) => (expression === "window.__playtest.panning()" ? readsWhilePanning-- > 0 : null),
    };

    await play({ browser, extraScreenshot: () => "before.jpg" });

    expect(readsWhilePanning).toBe(-1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^eval void window\.__playtest\.pan\(/);
  });

  it("fails loudly when the page never lets go of its keys", async () => {
    vi.useFakeTimers();
    const browser = { run: () => "", read: () => true };
    const played = play({ browser, extraScreenshot: () => "before.jpg" });
    const refused = expect(played).rejects.toThrow(/still holding/);
    await vi.runAllTimersAsync();
    await refused;
    vi.useRealTimers();
  });
});

it("requires the race winner and both actions on the result for this match", () => {
  const result = STEP_SETS["lab-race-finished"].steps.at(-1);
  const expired = STEP_SETS["lab-race-expired"].steps.at(-1);
  const path = `/results/${LAB_SPIRE.chainId}-${LAB_SPIRE.gameId}?end`;
  const buttons = [wordAt("launcherVictory.playAgain"), wordAt("app.results")];
  const played = { path, buttons, outcome: aspects[1].name };
  const withoutWinner = { ...played, outcome: wordAt("aspectPage.noFinisher") };
  expect(result.verify({ played }).status).toBe("completed");
  expect(expired.verify({ played: withoutWinner }).status).toBe("completed");
  expect(expired.verify({ played }).status).toBe("failed");
  expect(result.verify({ played: withoutWinner }).status).toBe("failed");
  for (const change of [
    { path: "/" },
    { buttons: buttons.slice(1) },
    { buttons: buttons.slice(0, 1) },
    { outcome: aspects[0].name },
  ]) {
    expect(result.verify({ played: { ...played, ...change } }).status).toBe("failed");
  }
});

describe("the Blitz spectator's zoom", () => {
  const verify = STEP_SETS["blitz-spectator"].steps.find((step) => step.name === "zoom").verify;
  const blitzMap = {
    scene: "map",
    rendered: "map",
    drawnMsAgo: 16,
    place: null,
    playable: true,
    dialogs: [],
    pressed: [],
  };

  it("completes on the drawn world map, which lights no place", () => {
    expect(verify({ seen: blitzMap, played: { before: 20, zoomedOut: 45, zoomedIn: 11 } }).status).toBe("completed");
  });

  it("fails with the realm's tiles drawn", () => {
    const local = { ...blitzMap, scene: "hex", rendered: "hex" };
    expect(verify({ seen: local, played: { before: 20, zoomedOut: 45, zoomedIn: 11 } }).status).toBe("failed");
  });
});

describe("the still map's zoom to the closest view", () => {
  const verify = STEP_SETS["still-map"].steps.find((step) => step.name === "zoom-in").verify;

  it("is the map's own closest distance", () => {
    expect(CLOSEST_CAMERA_DISTANCE).toBe(WORLDMAP_CAMERA_ZOOM.minDistance);
  });

  it("has a farthest view the plates read too: the map's own farthest distance", () => {
    expect(FARTHEST_CAMERA_DISTANCE).toBe(WORLDMAP_CAMERA_ZOOM.maxDistance);
    const out = STEP_SETS["frontier-plates"].steps.find((step) => step.name === "zoom-out").verify;
    expect(out({ seen: onTheMap, played: { distance: 45 } }).status).toBe("completed");
    expect(out({ seen: onTheMap, played: { distance: 30 } }).reason).toBe(
      "the camera stopped at distance 30, not the farthest (45)",
    );
  });

  it("completes at the closest distance, including a camera that started there", () => {
    expect(verify({ seen: onTheMap, played: { distance: 10 } }).status).toBe("completed");
    expect(verify({ seen: onTheMap, played: { distance: 10.02 } }).status).toBe("completed");
  });

  it("fails a camera that stopped short of the closest view", () => {
    expect(verify({ seen: onTheMap, played: { distance: 45 } })).toMatchObject({
      status: "failed",
      reason: "the camera stopped at distance 45, not the closest (10)",
    });
    expect(verify({ seen: onTheMap, played: { distance: 10.5 } }).status).toBe("failed");
  });

  it("fails when no distance was read, or it is not a number", () => {
    for (const played of [{ distance: null }, { distance: Number.NaN }, { distance: Infinity }, {}, undefined]) {
      expect(verify({ seen: onTheMap, played }).status).toBe("failed");
    }
  });

  it("fails off the map, whatever the distance", () => {
    const onTheRealm = { ...onTheMap, scene: "hex", rendered: "hex", place: "Realm" };
    expect(verify({ seen: onTheRealm, played: { distance: 10 } }).status).toBe("failed");
  });
});

describe("the still map's frames", () => {
  const verify = STEP_SETS["still-map"].steps.find((step) => step.name === "still-close").verify;

  it("completes with enough frames on the map", () => {
    expect(verify({ seen: onTheMap, played: { frames: 180 } }).status).toBe("completed");
  });

  it("fails a recording that caught too few frames to compare", () => {
    expect(verify({ seen: onTheMap, played: { frames: 4 } })).toMatchObject({
      status: "failed",
      reason: expect.stringContaining("only 4 frames"),
    });
  });
});

describe("the Blitz realm load", () => {
  it("plays the realm-load steps on a live Blitz game, its realm found by the top bar's Realm tab", () => {
    const blitz = STEP_SETS["blitz-realm-load"];
    const names = (steps) => steps.map((step) => step.name);
    const firstRealm = blitz.steps.find((step) => step.name === "first-realm").verify;
    const onTheRealm = {
      scene: "hex",
      rendered: "hex",
      drawnMsAgo: 16,
      place: "Realm",
      playable: true,
      dialogs: [],
      pressed: [],
    };

    expect(blitz.game.mode).toBe("blitz");
    expect(names(blitz.steps)).toEqual(names(STEP_SETS["lab-realm-load"].steps));
    expect(firstRealm({ seen: onTheRealm }).status).toBe("completed");
    expect(firstRealm({ seen: { ...onTheRealm, rendered: "map" } }).status).toBe("failed");
  });
});

describe("the Blitz still map", () => {
  const blitzMap = {
    scene: "map",
    rendered: "map",
    drawnMsAgo: 16,
    place: null,
    playable: true,
    dialogs: [],
    pressed: [],
  };
  const stepNames = (set) => STEP_SETS[set].steps.map((step) => step.name);

  it("opens the world map and holds the closest view to the same distance check, with no place bar to light", () => {
    const zoom = STEP_SETS["blitz-still-map"].steps.find((step) => step.name === "zoom-in").verify;
    expect(zoom({ seen: blitzMap, played: { distance: 10 } }).status).toBe("completed");
    expect(zoom({ seen: blitzMap, played: { distance: 20 } }).status).toBe("failed");
    expect(stepNames("blitz-still-map")).toEqual(["open-world", "still-medium", "zoom-in", "still-close"]);
  });
});

describe("holding the sun", () => {
  const verify = STEP_SETS["still-map-frozen-sun"].steps.find((step) => step.name === "freeze-sun").verify;

  it("completes once Override Time is ticked, and fails a build whose dev tools do not offer it", () => {
    expect(verify({ seen: onTheMap, played: { held: true } }).status).toBe("completed");
    expect(verify({ seen: onTheMap, played: { held: false } })).toMatchObject({
      status: "failed",
      reason: "the dev tools offer no Override Time to hold the sun",
    });
  });

  it("is a step list that opens the dev tools, unlike the still map it otherwise repeats", () => {
    expect(STEP_SETS["still-map-frozen-sun"].devOverlays).toBe(true);
    expect(STEP_SETS["still-map"].devOverlays).toBeUndefined();
  });
});

describe("a signed-in Frontier player's entry", () => {
  const verify = STEP_SETS.player.steps.find((step) => step.name === "enter-on-map").verify;

  it("passes an entry that opened the realm without its Barracks, then reached the map", () => {
    expect(verify({ seen: onTheMap, played: { opensRealm: true, enteredOn: "hex" } }).status).toBe("completed");
  });

  it("fails an entry that skipped the realm while its Barracks was still to build", () => {
    expect(verify({ seen: onTheMap, played: { opensRealm: true, enteredOn: null } }).status).toBe("failed");
  });

  it("takes a realm with its Barracks, or no realm of one's own, straight to the map", () => {
    expect(verify({ seen: onTheMap, played: { opensRealm: false } }).status).toBe("completed");
    expect(verify({ seen: onTheMap, played: { opensRealm: null } }).status).toBe("completed");
    const onTheRealm = { ...onTheMap, scene: "hex", rendered: "hex", place: "Realm" };
    expect(verify({ seen: onTheRealm, played: { opensRealm: false } }).status).toBe("failed");
  });
});

describe("entering Frontier", () => {
  const verify = verifyOf("enter-on-map");

  it("completes on the world map, and fails a session that opens on the realm", () => {
    expect(verify({ seen: onTheMap }).status).toBe("completed");
    const onTheRealm = { ...onTheMap, scene: "hex", rendered: "hex", place: "Realm" };
    expect(verify({ seen: onTheRealm }).status).toBe("failed");
  });
});

describe("reading the season", () => {
  const verify = verifyOf("season");
  const seen = (panels, pressed = []) => ({ ...onTheMap, panels, pressed });
  const board = words.seasonBoard.title;
  const desktop = {
    desktop: true,
    opened: seen(["Minimap", board], ["Season"]),
    closed: seen(["Minimap"], []),
  };
  const phone = { desktop: false, opened: seen([words.seasonBoard.phoneTitle]), closed: seen([]) };

  it("completes on a desktop when the Season place lit and its board drew in the rail, then closed", () => {
    expect(verify({ seen: onTheMap, played: desktop }).status).toBe("completed");
  });

  it("fails a desktop whose place stayed dark, whose board never drew, or whose board stayed", () => {
    const dark = { ...desktop, opened: seen(["Minimap", board]) };
    expect(verify({ seen: onTheMap, played: dark }).reason).toBe("the Season place was not lit");
    const empty = { ...desktop, opened: seen(["Minimap", "Season"], ["Season"]) };
    expect(verify({ seen: onTheMap, played: empty }).reason).toBe("the Season's board was not drawn");
    const stayed = { ...desktop, closed: seen(["Minimap", board]) };
    expect(verify({ seen: onTheMap, played: stayed }).reason).toBe("the Season's board did not close");
  });

  it("knows the board by its short name too, as a computer's rail writes it", () => {
    const short = seen(["Minimap", words.seasonBoard.phoneTitle], ["Season"]);
    expect(verify({ seen: onTheMap, played: { ...desktop, opened: short } }).status).toBe("completed");
    expect(verify({ seen: onTheMap, played: { ...desktop, closed: short } }).status).toBe("failed");
  });

  it("reads a phone's season from its tab: the board drew, then its × closed it", () => {
    expect(verify({ seen: onTheMap, played: phone }).status).toBe("completed");
    expect(verify({ seen: onTheMap, played: { ...phone, opened: seen([]) } }).reason).toBe(
      "the Season's board was not drawn",
    );
    expect(verify({ seen: onTheMap, played: { ...phone, closed: seen([words.seasonBoard.phoneTitle]) } }).reason).toBe(
      "the Season's board did not close",
    );
  });
});

describe("a story opened from the Feed", () => {
  const verify = verifyOf("open-feed-event");
  const to = { col: -1446133336, row: -1596959636 };
  // The selected tile is a contract hex: the address's, one map centre (1,596,960,486) out on both axes.
  const tile = { col: 150827150, row: 850 };
  const selected = { ...onTheMap, selection: { hex: tile, camera: tile } };
  const played = { row: "12:31 A fight · Guard holds", to, reloaded: false };

  it("completes on the map at the story's place, selected, in the same page", () => {
    expect(verify({ seen: selected, played }).status).toBe("completed");
  });

  it("fails a phone whose Feed never opened, and is blocked only when an opened Feed holds no story", () => {
    expect(verify({ seen: selected, played: { feed: false, row: null } }).reason).toBe("the Feed did not open");
    expect(verify({ seen: selected, played: { feed: true, row: null } }).status).toBe("blocked");
    expect(verify({ seen: selected, played: { ...played, feed: true } }).status).toBe("completed");
  });

  it("fails a page that loaded again, a place not selected, another tile selected, or the camera elsewhere", () => {
    expect(verify({ seen: selected, played: { ...played, reloaded: true } }).reason).toBe(
      "the page loaded again to open the story",
    );
    expect(verify({ seen: onTheMap, played }).reason).toBe("the story's place: nothing was selected");
    const elsewhere = { ...onTheMap, selection: { hex: { col: 150827151, row: 850 }, camera: tile } };
    expect(verify({ seen: elsewhere, played }).status).toBe("failed");
    const lookingAway = { ...onTheMap, selection: { hex: tile, camera: { col: 150826822, row: 850 } } };
    expect(verify({ seen: lookingAway, played }).reason).toBe(
      'the story\'s place: the camera looks at {"col":150826822,"row":850}, not the selected tile {"col":150827150,"row":850}',
    );
  });

  it("is blocked when the Feed shows no story", () => {
    expect(verify({ seen: onTheMap, played: { row: null } }).status).toBe("blocked");
  });
});

describe("visiting other realms", () => {
  const verify = verifyOf("visit-realm");
  const site = { col: -1446133336, row: -1596959636 };
  const tile = { col: 150827150, row: 850 };
  const theirs = { id: 1508272, owner: "0x2", realm: true, ownedByViewer: false };
  const onTheRealm = { ...onTheMap, selection: { hex: tile, camera: tile, structure: theirs } };
  const visit = {
    row: "#2 clientlane",
    realm: true,
    map: true,
    realmHex: site,
    mapHex: site,
    reloaded: false,
    seen: onTheRealm,
  };
  const twoVisits = (second) => ({ visits: [visit, { ...visit, row: "#4 djizus", ...second }] });

  it("completes when each realm and then the map on it opened in the same page, it selected and in view", () => {
    expect(verify({ seen: onTheRealm, played: twoVisits({}) }).status).toBe("completed");
  });

  it("fails a later visit whose map selected another realm or nothing, or looks elsewhere", () => {
    const own = {
      ...onTheRealm,
      selection: { ...onTheRealm.selection, structure: { ...theirs, ownedByViewer: true } },
    };
    expect(verify({ seen: own, played: twoVisits({ seen: own }) }).reason).toBe(
      "visit 2 (#4 djizus): it is not the realm selected",
    );
    expect(verify({ seen: onTheMap, played: twoVisits({ seen: onTheMap }) }).reason).toBe(
      "visit 2 (#4 djizus): it is not the realm selected",
    );
    const away = { ...onTheRealm, selection: { ...onTheRealm.selection, camera: { col: 97316650, row: 850 } } };
    expect(verify({ seen: away, played: twoVisits({ seen: away }) }).status).toBe("failed");
  });

  it("fails a visit that loaded the page again or opened the map elsewhere", () => {
    expect(verify({ seen: onTheRealm, played: twoVisits({ reloaded: true }) }).reason).toBe(
      "visit 2 (#4 djizus): the page loaded again",
    );
    const elsewhere = twoVisits({ mapHex: { col: site.col + 1, row: site.row } });
    expect(verify({ seen: onTheRealm, played: elsewhere }).status).toBe("failed");
    expect(verify({ seen: onTheRealm, played: twoVisits({ map: false }) }).reason).toBe(
      "visit 2 (#4 djizus): the map never opened on it",
    );
  });

  it("is blocked when the board lists no other realm", () => {
    expect(verify({ seen: onTheMap, played: { visits: [{ row: null }] } }).status).toBe("blocked");
  });
});

describe("a neighbour's realm visited, left, and visited and left again (lab-visit)", () => {
  const verify = (name) => STEP_SETS["lab-visit"].steps.find((step) => step.name === name).verify;
  const card = (title, controls = []) => ({ title, controls });
  const building = (hover, opened) => ({ offset: [0, 0], hover, card: opened });
  const plot = (opened) => ({ offset: [0, 0], hover: null, card: opened });
  const found = ["Barracks", "Farm", "Storeroom", "Castle"];
  const visitTaps = [...found.map((name) => building(name, card(name))), plot(null)];

  it("passes a visit with no action on a visited desktop building and nothing signed", () => {
    for (const name of ["visit-plots", "visit-again-plots"])
      expect(verify(name)({ played: { taps: visitTaps, signed: 0 } }).status).toBe("completed");
  });

  it("fails a visit's card read off another building, one that orders, an open plot's card, or a signed command", () => {
    const played = (taps, signed = 0) => ({ played: { taps: [...visitTaps, ...taps], signed } });
    expect(verify("visit-plots")(played([building("Barracks", card("Supply yard"))])).reason).toBe(
      "a tap at 0,0 on Barracks opened Supply yard",
    );
    expect(verify("visit-plots")(played([building("Barracks", null)])).reason).toBe(
      "a tap at 0,0 on Barracks opened no card",
    );
    expect(verify("visit-plots")(played([building("Farm", card("Farm", ["Close", "Delete"]))])).reason).toBe(
      "the visit's Farm card offers Close, Delete",
    );
    expect(verify("visit-plots")(played([building("Castle", card("Castle", ["Close", "Upgrade"]))])).status).toBe(
      "failed",
    );
    expect(verify("visit-plots")(played([plot(card("Build"))])).reason).toBe("an open plot at 0,0 opened Build");
    expect(verify("visit-plots")(played([], 1)).reason).toBe("the visit signed 1 commands");
  });

  it("fails a sweep that found too few buildings to judge", () => {
    expect(
      verify("visit-plots")({ played: { taps: [building("Storeroom", card("Storeroom"))], signed: 0 } }).status,
    ).toBe("failed");
  });

  it("passes home when each building's card is its hover's and an open plot opens Build", () => {
    const taps = [...found.map((name) => building(name, card(name, ["Close", "Delete"]))), plot(card("Build"))];
    expect(verify("home-plots")({ played: { taps, signed: 0 } }).status).toBe("completed");
  });

  it("fails home on a card that names another building than its hover, or no Build", () => {
    const taps = [...found.map((name) => building(name, card(name))), plot(card("Build"))];
    expect(
      verify("home-plots")({ played: { taps: [...taps, building("Barracks", card("Supply yard"))] } }).reason,
    ).toBe("a tap at 0,0 on Barracks opened Supply yard");
    expect(verify("home-plots")({ played: { taps: taps.slice(0, -1) } }).reason).toBe("no open plot opened Build");
  });

  const onTheBoard = { ...onTheMap, scene: "hex", rendered: "hex", place: null };
  const drawn = (realm) => ({ board: { realm, laidOut: 9, missing: [] }, offScreen: [] });
  const arrived = { row: "#2 Lord 0222", map: true, realm: true, foot: "Visit Lord 0222", ...drawn(8) };

  it("takes a visit by its drawn board and its foot, with no place lit (a phone's place bar gives way to Leave)", () => {
    for (const name of ["visit", "visit-again"]) {
      expect(verify(name)({ seen: onTheBoard, played: arrived }).status).toBe("completed");
      expect(verify(name)({ seen: onTheBoard, played: { ...arrived, map: null } }).reason).toBe(
        "the visit never opened the map",
      );
      expect(verify(name)({ seen: onTheMap, played: arrived }).reason).toBe("the visited realm never opened");
      expect(verify(name)({ seen: onTheBoard, played: { ...arrived, foot: null } }).status).toBe("failed");
      expect(verify(name)({ seen: onTheBoard, played: { row: null } }).status).toBe("blocked");
    }
  });

  it("fails a visit whose board draws the player's realm", () => {
    expect(verify("visit")({ seen: onTheBoard, played: { ...arrived, ...drawn(7) } }).reason).toBe(
      "the board draws realm 7, not realm 8",
    );
  });

  const home = { ...onTheMap, scene: "hex", rendered: "hex", place: "Realm" };
  const left = { home: true, foot: null, ...drawn(7) };

  it("passes Leave with the player's board drawn whole and the HUD on the screen", () => {
    for (const name of ["leave", "leave-again"])
      expect(verify(name)({ seen: home, played: left }).status).toBe("completed");
  });

  // Owner, 28 October 2026, "and clicking leave does that": the player's plots drawn with their shadows and no building
  // models, the realm panel half off the screen's left edge.
  it("fails Leave on the reported board, its buildings laid out with no model, and on a HUD past the screen's edge", () => {
    const bare = { ...left, board: { realm: 7, laidOut: 9, missing: ["10,9", "11,9", "11,10"] } };
    expect(verify("leave")({ seen: home, played: bare }).reason).toBe(
      "3 buildings stand without their model: 10,9 11,9 11,10",
    );
    const clipped = { ...left, offScreen: ["Realm at -160,64,160,420"] };
    expect(verify("leave-again")({ seen: home, played: clipped }).reason).toBe(
      "the HUD reaches past the screen: Realm at -160,64,160,420",
    );
  });

  it("fails Leave on a board that lays out fewer buildings than the realm holds, draws another realm, or none", () => {
    expect(
      verify("leave")({ seen: home, played: { ...left, board: { realm: 7, laidOut: 0, missing: [] } } }).reason,
    ).toBe("the board lays out 0 of the realm's 9 buildings");
    expect(verify("leave")({ seen: home, played: { ...left, ...drawn(8) } }).reason).toBe(
      "the board draws realm 8, not realm 7",
    );
    expect(verify("leave")({ seen: home, played: { ...left, board: null } }).reason).toBe(
      "the realm's board is not drawn",
    );
  });

  it("fails Leave when the visit's foot stays", () => {
    expect(verify("leave")({ seen: home, played: { ...left, foot: "Visit Lord 0222" } }).status).toBe("failed");
  });
});

describe("an order beside the army whose plate is open", () => {
  it("counts the move once even when the previous step also moved an army", async () => {
    const move = STEP_SETS["lab-actions"].steps.find((step) => step.name === "move");
    const verify = (sent) =>
      move.verify({
        played: { armyId: 201, chainFrom: 1 },
        window: { from: 0 },
        probe: { inputs: [{ t: 1 }], frames: [0, 10], marks: [{ name: "presented:walk:201", t: 9 }] },
        actionLatency: {
          chainAnswers: ["Move", ...sent].map((kind) => ({ kind })),
          clientActions: [
            {
              send: {
                stages: [
                  { stage: "command", at: 2 },
                  { stage: "answered", at: 3 },
                ],
              },
              phases: { diff_received: 4, store_applied: 5 },
            },
          ],
        },
      });
    expect((await verify(["Move"])).status).toBe("completed");
    expect((await verify([])).reason).toBe("expected one Move, received nothing");
    expect((await verify(["Move", "Move"])).reason).toBe("expected one Move, received Move, Move");
  });

  it("aims from the selected army's tile when its plate stands in place of its token", async () => {
    const move = STEP_SETS["lab-actions"].steps.find((step) => step.name === "move");
    const army = "1,498 Knights";
    const hovered = [];
    const rightClicked = [];
    const browser = {
      armies: () => [{ label: army, stamina: 80 }],
      read: (expression) => {
        if (expression.includes('button[aria-pressed="true"]')) return army;
        if (expression.includes("data-order-line")) return "Move";
        if (expression.includes('"army:"')) return {};
        return null;
      },
      observe: () => ({
        now: 1,
        selection: {
          hex: { col: 655, row: 49 },
          army: { id: 201, hex: { col: 655, row: 49 }, orders: 59 },
          hexOnScreen: { x: 1000, y: 500 },
        },
      }),
      hover: (offset) => hovered.push(offset),
      rightClick: (offset) => rightClicked.push(offset),
    };
    const played = await move.play({ browser, owner: { sleep: async () => {} }, extraScreenshot: () => "before.jpg" });
    expect(played).toMatchObject({ army, armyId: 201, armyAt: [40, -40], offered: ["Move"], target: [105, -135] });
    expect(hovered).toEqual([[105, -135]]);
    expect(rightClicked).toEqual([[105, -135]]);
  });
});

describe("the system Back from the realm", () => {
  const verify = STEP_SETS["lab-actions"].steps.find((step) => step.name === "back-to-map").verify;
  const inThePage = { from: "hex", arrived: true, path: "/g/0x1ab9/1/map", reloaded: false };

  it("completes on the drawn map with Map lit, in the same page", () => {
    expect(verify({ seen: onTheMap, played: inThePage })).toMatchObject({ status: "completed", scene: "map" });
  });

  it("fails a route on the map with Map lit while the realm is still drawn", () => {
    const realmDrawnUnderTheMapRoute = { ...onTheMap, rendered: "hex" };
    expect(verify({ seen: realmDrawnUnderTheMapRoute, played: inThePage })).toMatchObject({
      status: "failed",
      reason: expect.stringContaining("hex drawn"),
    });
  });

  it("fails a map drawn behind a gate that still stands over it", () => {
    expect(verify({ seen: { ...onTheMap, playable: false }, played: inThePage })).toMatchObject({
      status: "failed",
      reason: expect.stringContaining("the gate still over it"),
    });
  });

  it("fails the map route with Map lit when the page has drawn nothing for seconds", () => {
    const stoppedRenderer = { ...onTheMap, drawnMsAgo: 30_000 };
    expect(verify({ seen: stoppedRenderer, played: inThePage })).toMatchObject({
      status: "failed",
      reason: expect.stringContaining("drawn 30000 ms ago"),
    });
  });

  it("fails a Back that left the game or stayed on the realm", () => {
    const home = { scene: null, rendered: null, place: null, dialogs: [], pressed: [] };
    const realm = { ...onTheMap, scene: "hex", rendered: "hex", place: "Realm" };
    expect(verify({ seen: home, played: { ...inThePage, arrived: false, path: "/" } }).status).toBe("failed");
    expect(verify({ seen: realm, played: { ...inThePage, arrived: false } }).status).toBe("failed");
  });

  it("fails a Back that loaded the page afresh, even onto the map", () => {
    expect(verify({ seen: onTheMap, played: { ...inThePage, reloaded: true } })).toMatchObject({
      status: "failed",
      reason: "the system Back loaded the page afresh",
    });
  });

  it("blocks when no realm was open, so a Back from the map proves nothing", () => {
    expect(verify({ seen: onTheMap, played: { from: "map" } })).toMatchObject({
      status: "blocked",
      reason: "no realm was open to go back from",
    });
  });
});

describe("the ownership-ring steps", () => {
  const ringStep = (name) => STEP_SETS["ownership-rings"].steps.find((step) => step.name === name).verify;
  const ownRealm = { id: 1, owner: "0xa11ce", realm: true, ownedByViewer: true };
  const selected = (structure, ringedHexes) => ({
    ...onTheMap,
    selection: { hex: { col: 4, row: 5 }, structure, ringedHexes },
  });
  const nothing = { ...onTheMap, selection: { hex: null, structure: null, ringedHexes: 0 } };

  it("completes a selected phase only on the player's own realm with its holdings ringed, keeping the ring count", () => {
    expect(ringStep("select-realm")({ seen: selected(ownRealm, 4) })).toEqual({
      status: "completed",
      selection: { hex: { col: 4, row: 5 }, structure: ownRealm, ringedHexes: 4 },
    });
    expect(ringStep("selected-idle")({ seen: selected(ownRealm, 4) }).status).toBe("completed");
  });

  it("fails a tap that selected nothing, the wrong entity, or a realm whose holdings are not ringed", () => {
    const verify = ringStep("select-realm");
    expect(verify({ seen: nothing }).reason).toBe("no structure is selected (hex null)");
    expect(verify({ seen: selected({ ...ownRealm, id: 9, ownedByViewer: false }, 2) }).reason).toBe(
      "structure 9 is selected, not the player's own realm",
    );
    expect(verify({ seen: selected({ ...ownRealm, id: 8, realm: false }, 2) }).status).toBe("failed");
    expect(verify({ seen: selected(ownRealm, 0) }).reason).toBe("the selected realm's holdings are not ringed");
  });

  it("fails an unselected phase that still holds a selection or rings, and completes a clear one", () => {
    expect(ringStep("cleared-idle")({ seen: selected(ownRealm, 4) }).reason).toBe(
      "the map still holds a selection or rings",
    );
    expect(
      ringStep("unselected-idle")({ seen: { ...nothing, selection: { ...nothing.selection, ringedHexes: 1 } } }).status,
    ).toBe("failed");
    expect(ringStep("unselected-idle")({ seen: nothing }).status).toBe("completed");
  });

  it("fails every selection phase on a page that does not report its selection", () => {
    for (const name of ["unselected-idle", "select-realm", "selected-idle", "cleared-idle"]) {
      expect(ringStep(name)({ seen: { ...onTheMap, selection: null } }).status).toBe("failed");
    }
  });
});

describe("the Blitz order steps", () => {
  const blitzStep = (name) => STEP_SETS["blitz-orders"].steps.find((step) => step.name === name).verify;
  const army = (hex, orders) => ({ id: 7, hex, orders });
  const home = { col: 10, row: 10 };
  const moved = { col: 11, row: 10 };
  const window = { from: 0, to: 100 };
  // The army trace of one move: requested, sent with its hash, and confirmed unless the node refused it.
  const traceOfOneMove = ({ confirmed }) => ({
    armyMovement: [
      { phase: "move_requested", entityId: 7, wallTimeMs: 10 },
      { phase: "tx_submitted", entityId: 7, wallTimeMs: 20, txHash: "0x1" },
      ...(confirmed ? [{ phase: "tx_confirmed", entityId: 7, wallTimeMs: 40 }] : []),
    ],
  });
  // The tile panel's hex follows the selected army unless a case says where it stayed.
  // The probe's readings of the selected army's plate through the step: [page time, stamina].
  const ordered = (played, { confirmed = true, tile = played.after?.hex ?? null, plateStamina = [] } = {}) => ({
    seen: { ...onTheMap, selection: { hex: tile, structure: null, ringedHexes: 0, army: played.after ?? null } },
    played: {
      before: army(home, 6),
      target: { offset: [137, 0], verb: "Move" },
      scanned: [],
      sent: true,
      inFlight: army(home, 0),
      ...played,
    },
    actionLatency: traceOfOneMove({ confirmed }),
    window,
    probe: { plateStamina },
  });

  it("completes an order whose army stayed selected through it and is offered orders from where it went", () => {
    const verdict = blitzStep("order-kept")(ordered({ after: army(moved, 5) }));
    expect(verdict).toMatchObject({ status: "completed", before: army(home, 6), after: army(moved, 5) });
    expect(verdict.orders.commands).toEqual([{ kind: "move", hash: "0x1", confirmed: true }]);
  });

  it("fails an order whose army's plate climbed back to an older bar while it walked", () => {
    // A walk that redraws the plate from a stale record: 13, then 22 (a bar it had before), then 3.
    const staleWalk = [
      [10, 13],
      [30, 22],
      [50, 3],
    ];
    expect(blitzStep("order-kept")(ordered({ after: army(moved, 5) }, { plateStamina: staleWalk })).reason).toBe(
      "the army's plate read 13 stamina, then 22: a bar it no longer has",
    );
    const paidThenRegenerating = [
      [10, 13],
      [30, 3],
      [50, 4],
    ];
    expect(
      blitzStep("order-kept")(ordered({ after: army(moved, 5) }, { plateStamina: paidThenRegenerating })).status,
    ).toBe("completed");
  });

  it("fails an order that handed the selection away, at the send or at the outcome", () => {
    expect(blitzStep("order-kept")(ordered({ after: null })).reason).toBe(
      "the army was not selected after its order's outcome",
    );
    expect(blitzStep("order-kept")(ordered({ inFlight: null, after: army(moved, 5) })).reason).toBe(
      "the army was not selected while its order was in flight",
    );
    expect(blitzStep("second-order")(ordered({ before: null })).reason).toBe(
      "no army was selected when the step began: the step before left none selected",
    );
  });

  it("fails an order offered nothing from its new tile, or offered orders where it stood, or never confirmed", () => {
    expect(blitzStep("order-kept")(ordered({ after: army(moved, 0) })).reason).toBe(
      "the army was offered no orders after its outcome",
    );
    expect(blitzStep("order-kept")(ordered({ after: army(home, 6) })).reason).toBe(
      "the army is not offered orders from the tile its order took it to",
    );
    expect(blitzStep("order-kept")(ordered({ after: army(moved, 5) }, { confirmed: false })).reason).toBe(
      "0 orders were sent and confirmed, not 1",
    );
  });

  it("fails an order whose army stayed selected while the tile panel stayed on the tile it left", () => {
    expect(blitzStep("order-kept")(ordered({ after: army(moved, 5) }, { tile: home })).reason).toBe(
      "the tile panel names (10, 10), not the selected army's tile (11, 10)",
    );
    expect(blitzStep("order-kept")(ordered({ after: army(moved, 5) }, { tile: null })).reason).toBe(
      "the tile panel names no tile, not the selected army's tile (11, 10)",
    );
    expect(
      blitzStep("order-refused")(ordered({ after: army(home, 6) }, { confirmed: false, tile: moved })).reason,
    ).toBe("the tile panel names (11, 10), not the selected army's tile (10, 10)");
  });

  it("completes an explore that leaves the army where it stood, and fails a move that does", () => {
    const explore = { target: { offset: [137, 0], verb: "Explore" } };
    expect(blitzStep("order-kept")(ordered({ ...explore, after: army(home, 4) })).status).toBe("completed");
    expect(blitzStep("order-kept")(ordered({ after: army(home, 4) })).reason).toBe(
      "the army is not offered orders from the tile its order took it to",
    );
  });

  it("fails each order step whose last report is missing, has no army, or another army selected", () => {
    const withSelection = (step, played, selection, options) => {
      const input = ordered(played, options);
      return blitzStep(step)({ ...input, seen: { ...input.seen, selection } });
    };
    const cases = [
      ["order-kept", { after: army(moved, 5) }, {}],
      ["second-order", { after: army(moved, 5) }, {}],
      ["order-refused", { after: army(home, 6) }, { confirmed: false }],
    ];
    for (const [step, played, options] of cases) {
      const tile = played.after.hex;
      expect(withSelection(step, played, undefined, options).reason).toBe(
        "the page reported no map selection after the step",
      );
      expect(withSelection(step, played, { hex: tile, army: null }, options).reason).toBe(
        "the page's last report has no army selected, not army 7",
      );
      expect(withSelection(step, played, { hex: tile, army: { id: 8, hex: tile, orders: 5 } }, options).reason).toBe(
        "the page's last report has army 8 selected, not army 7",
      );
    }
  });

  it("is blocked, not passed, when no tile around the army offers it a move or an explore", () => {
    expect(
      blitzStep("order-kept")(ordered({ target: null, scanned: [{ verb: "Attack" }, { verb: null }] })),
    ).toMatchObject({ status: "blocked", reason: expect.stringContaining("Attack, nothing") });
  });

  it("completes a refusal only with the army still selected where it stood and offered its orders again", () => {
    const refused = (after) => blitzStep("order-refused")(ordered({ after }, { confirmed: false }));
    expect(refused(army(home, 6)).status).toBe("completed");
    expect(refused(null).reason).toBe("the army was not selected after its order was refused");
    expect(refused(army(moved, 5)).reason).toBe("the army moved on a refused order");
    expect(refused(army(home, 0)).reason).toBe("the army was offered no orders after the refusal");
  });

  it("completes a deselection in flight only when the army stays unselected once its order is confirmed", () => {
    const verify = blitzStep("deselect-in-flight");
    expect(verify(ordered({ escapes: 2, deselected: true })).status).toBe("completed");
    const selectedAgain = ordered({ escapes: 2, deselected: true });
    selectedAgain.seen.selection.army = army(moved, 5);
    expect(verify(selectedAgain).reason).toBe("the army was selected again at its order's outcome");
    expect(verify(ordered({ escapes: 3, deselected: false })).reason).toBe(
      "3 Escapes left the army selected while its order was in flight",
    );
  });

  it("is blocked when Tab selects no army, and fails on a page that does not report its selection", () => {
    const verify = blitzStep("select-army");
    const reporting = { ...onTheMap, selection: { hex: null, structure: null, ringedHexes: 0, army: null } };
    expect(verify({ seen: reporting, played: { army: null } }).status).toBe("blocked");
    expect(verify({ seen: reporting, played: { army: army(home, 6) } }).status).toBe("completed");
    expect(verify({ seen: { ...onTheMap, selection: null }, played: { army: army(home, 6) } }).status).toBe("failed");
  });
});

describe("the HUD's layout on the map", () => {
  const verify = verifyOf("hud-layout");
  const desktop = { width: 1280, height: 800 };
  // A Frontier desktop at 1280 by 800: the top bar's chip, the left column's strip, purse, armies and minimap, the
  // rail's events and chat, a round place at the foot.
  const parts = {
    "uxplay #12 Season": { left: 676, top: 4, right: 893, bottom: 40 },
    strip: { left: 12, top: 60, right: 332, bottom: 144 },
    "LORDS 1,240": { left: 220, top: 150, right: 324, bottom: 178 },
    Armies: { left: 12, top: 186, right: 332, bottom: 460 },
    Minimap: { left: 12, top: 468, right: 332, bottom: 780 },
    Events: { left: 948, top: 60, right: 1268, bottom: 110 },
    Research: { left: 560, top: 720, right: 610, bottom: 790 },
  };
  const minimap = parts.Minimap;
  const judged = (layout) =>
    verify({ seen: onTheMap, played: { layout: { viewport: desktop, minimap, covered: [], ...layout } } });

  it("completes with every part drawn whole on the page, none over another, every control reachable", () => {
    expect(judged({ parts }).status).toBe("completed");
  });

  it("fails a desktop with no minimap, except on Frontier where no minimap is drawn", () => {
    expect(judged({ parts, minimap: null }).reason).toBe("not drawn: the minimap");
    expect(judged({ parts, frontier: true, minimap: null }).status).toBe("completed");
  });

  it("fails a part pushed off the page, two parts over each other, or a control drawn over", () => {
    expect(judged({ parts: { ...parts, Minimap: { ...minimap, bottom: 820 } } }).reason).toBe("off the page: Minimap");
    expect(
      judged({ parts: { ...parts, "LORDS 1,240": { ...parts["LORDS 1,240"], top: 180, bottom: 210 } } }).reason,
    ).toBe("overlapping: LORDS 1,240 over Armies");
    expect(judged({ parts, covered: ["Research: Research"] }).reason).toBe("covered controls: Research: Research");
  });

  it("fails a part whose content runs past its edge, naming it", () => {
    expect(judged({ parts, spilled: ["Realm"] }).reason).toBe("content past its edge: Realm");
  });

  it("fails words cut short or broken between their letters, naming them", () => {
    expect(judged({ parts, unread: ["Watchtowers"] }).reason).toBe("words cut short or broken: Watchtowers");
  });

  it("fails a region holding more than seven parts, and holds one of seven", () => {
    expect(judged({ parts, regions: { holdings: 4, commands: 7 } }).status).toBe("completed");
    expect(judged({ parts, regions: { holdings: 4, commands: 8 } }).reason).toBe("more than seven parts: commands (8)");
  });

  it("fails off the map, however the HUD lies", () => {
    const onTheRealm = { ...onTheMap, scene: "hex", rendered: "hex", place: "Realm" };
    expect(
      verify({ seen: onTheRealm, played: { layout: { viewport: desktop, parts, minimap, covered: [] } } }).status,
    ).toBe("failed");
  });
});

describe("the plate steps (a live Blitz's map plates, read as drawn)", () => {
  const verify = STEP_SETS["blitz-plates"].steps.find((step) => step.name === "plates-hovered").verify;
  const sides = { own: "rgb(102, 221, 171)", ally: "rgb(106, 168, 255)", enemy: "rgb(255, 123, 107)" };
  const clear = { labels: 34, opened: 1, tokens: 33, orderLine: null, overlaps: [], crowded: [], sides, things: [] };

  it("completes when no reading holds a token, plate or order line over or crowding another", () => {
    const played = {
      readings: [
        { offset: [65, -95], seen: clear },
        { offset: [137, 0], seen: clear },
      ],
    };
    expect(verify({ played }).status).toBe("completed");
  });

  it("fails on the first reading where two overlap or crowd, naming the tile hovered", () => {
    const overlap = { ...clear, overlaps: [{ a: "djizus T1 1,501", b: "The Vanguard", gap: -12 }] };
    const crowded = { ...clear, crowded: [{ a: "Attack", b: "Tamsin T2 700", gap: 2 }] };
    expect(verify({ played: { readings: [{ offset: [137, 0], seen: overlap }] } })).toMatchObject({
      status: "failed",
      offset: [137, 0],
      reason: "1 pairs overlap",
    });
    expect(verify({ played: { readings: [{ offset: null, seen: crowded }] } }).reason).toBe(
      "1 pairs stand closer than 4px",
    );
  });

  it("fails an opened plate that does not cover the token drawn for its thing before it opened", () => {
    const token = { kind: "token", key: "army:5", open: false, text: "T3 600", x: 400, y: 500, w: 64, h: 46 };
    const before = { ...clear, things: [token] };
    // Its army as drawn: its model's top at y 560 and its label point at y 546, under the token's foot (546).
    const over = { tile: { x: 432, y: 600 }, top: { x: 432, y: 560 }, point: { x: 432, y: 546 } };
    const plate = (x, y) => ({
      kind: "plate",
      key: "army:5",
      open: true,
      text: "Lord 3f2a",
      x,
      y,
      w: 174,
      h: 80,
      over,
    });
    // Over the token: its middle (432, 523) under the plate.
    const inPlace = { ...clear, things: [plate(345, 466)] };
    expect(verify({ played: { before, readings: [{ offset: null, seen: inPlace }] } }).status).toBe("completed");
    // 52px above it (the reviewer's crowded case): the token's middle is below the plate.
    const far = { ...clear, things: [plate(345, 414)] };
    expect(verify({ played: { before, readings: [{ offset: null, seen: far }] } }).reason).toBe(
      "1 opened plates stand away from their thing's token",
    );
  });

  it("measures an army against its own label point", () => {
    expect(ARMY_LABEL_POINT).toBe(ARMY_PLATE_HEIGHT);
  });

  it("fails a label that reaches down onto its thing, or stands beside it, as the renderer places the thing", () => {
    // An army's tile at (420, 560) on screen, its tallest model's top at (432, 520) and its label point at (434, 514),
    // leaning right as drawn.
    const over = { tile: { x: 420, y: 560 }, top: { x: 432, y: 520 }, point: { x: 434, y: 514 } };
    const token = (x, y) => ({ kind: "token", key: "army:5", open: false, text: "T1 1,500", x, y, w: 64, h: 50, over });
    const reading = (thing) => ({ played: { readings: [{ offset: null, seen: { ...clear, things: [thing] } }] } });
    // Its foot on the label point, 6px over the model's top, across it: above it.
    expect(verify(reading(token(400, 464))).status).toBe("completed");
    // Centred on that point (owner-army-label-on.png): its lower half over the army.
    expect(verify(reading(token(400, 489))).reason).toBe("1 labels stand on their thing or away from it");
    // A step aside (owner-camp-label-zoomout.png): its span no longer over the thing.
    expect(verify(reading(token(470, 464))).reason).toBe("1 labels stand on their thing or away from it");
    // A narrow token at a screen's edge, where the thing leans far: on its label point, past the top's x, still over it.
    const leaning = { tile: { x: 1595, y: 329 }, top: { x: 1699, y: 172 }, point: { x: 1716, y: 146 } };
    expect(verify(reading({ ...token(1701, 116), w: 30, h: 30, over: leaning })).status).toBe("completed");
  });

  it("fails a reading where a label takes pointer input, or a click at a label lands on it", () => {
    const reading = (seen) => ({ played: { readings: [{ offset: null, seen: { ...clear, ...seen } }] } });
    expect(verify(reading({ takers: 0, caught: [] })).status).toBe("completed");
    expect(verify(reading({ takers: 2, caught: [] })).reason).toBe(
      "labels take pointer input: 2 elements, a click caught on 0",
    );
    expect(verify(reading({ takers: 0, caught: ["T1 500"] })).reason).toBe(
      "labels take pointer input: 0 elements, a click caught on 1",
    );
  });

  it("clicks each label, token or plate, and the same point with the labels hidden: labels never take a click", async () => {
    // The owner, 2026-10-20: "I wanna remove the clicking the label select the structure/army [...] we click the tile
    // and that's it". A token's thing is measured (`over`), but its click must still land on the tile under the pointer.
    const step = STEP_SETS["frontier-plates"].steps.find((one) => one.name === "labels-click-through-far");
    const token = { kind: "token", text: "T1 500", x: 950, y: 480, w: 60, h: 40, over: { tile: { x: 980, y: 600 } } };
    const plate = { kind: "plate", text: "Own B", x: 1100, y: 300, w: 180, h: 80 };
    const line = { kind: "order line", text: "Attack", x: 700, y: 700, w: 90, h: 50 };
    const taps = [];
    const hidden = [];
    let layer = "";
    const browser = {
      read: (expression) =>
        expression === "JSON.stringify({ width: innerWidth, height: innerHeight })"
          ? { width: 1920, height: 1080 }
          : { things: [token, plate, line] },
      run: ([, script]) => {
        layer = script.includes('"hidden"') ? "hidden" : "";
      },
      press: () => undefined,
      tap: (offset) => {
        taps.push(offset);
        hidden.push(layer === "hidden");
      },
      observe: () => ({ selection: { hex: { col: 4, row: 7 } } }),
    };
    vi.useFakeTimers();
    try {
      const playing = step.play({ browser, extraScreenshot: () => undefined });
      await vi.runAllTimersAsync();
      const played = await playing;
      // The token's middle (980, 500) and the plate's (1190, 340), each clicked shown then hidden; the order line never.
      expect(taps).toEqual([
        [20, -40],
        [20, -40],
        [230, -200],
        [230, -200],
      ]);
      expect(hidden).toEqual([false, true, false, true]);
      expect(played.clicks.map((click) => [click.kind, click.at])).toEqual([
        ["token", [20, -40]],
        ["plate", [230, -200]],
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails any click at a label that selected another tile than the same click with the labels hidden", () => {
    const click = STEP_SETS["frontier-plates"].steps.find((step) => step.name === "labels-click-through-far").verify;
    const hex = (col, row) => ({ col, row });
    const token = { label: "T1 500", kind: "token", at: [10, -40], shown: hex(4, 7), expected: hex(4, 7) };
    const plate = { label: "Own B", kind: "plate", at: [60, -40], shown: hex(5, 6), expected: hex(5, 6) };
    expect(click({ played: { clicks: [token, plate] } }).status).toBe("completed");
    // The token's click selected its own thing's tile, not the tile under the pointer.
    expect(click({ played: { clicks: [{ ...token, shown: hex(4, 6) }] } }).reason).toBe(
      "1 clicks at a label did not select the tile beneath it",
    );
    expect(click({ played: { clicks: [{ ...plate, shown: null }] } }).status).toBe("failed");
    expect(click({ played: { clicks: [] } }).status).toBe("blocked");
  });

  it("calls a page that does not report its world blocked: its labels were not measured against their things", () => {
    const token = {
      kind: "token",
      key: "army:5",
      open: false,
      text: "T3 600",
      x: 400,
      y: 500,
      w: 64,
      h: 46,
      over: null,
    };
    const seen = { ...clear, world: false, things: [token] };
    expect(verify({ played: { readings: [{ offset: null, seen }] } }).status).toBe("blocked");
  });

  it("calls a view with no label drawn blocked: an empty map proves nothing either way", () => {
    const empty = { ...clear, labels: 0, opened: 0, tokens: 0 };
    expect(verify({ played: { readings: [{ offset: null, seen: empty }] } }).status).toBe("blocked");
  });
});

describe("the player's Wheat store card", () => {
  const verify = STEP_SETS.player.steps.find((step) => step.name === "wheat-store").verify;

  it("requires the card to open and close through its store control", () => {
    expect(verify({ played: { opened: true, closed: false } }).status).toBe("completed");
    expect(verify({ played: { opened: false, closed: false } }).status).toBe("failed");
    expect(verify({ played: { opened: true, closed: true } }).status).toBe("failed");
  });
});

// A failed preparation must never delete some other army left selected on the map.
it("delete-rehearsal-army refuses to act before the rehearsal army is identified", async () => {
  const step = STEP_SETS["army-management"].steps.find((step) => step.name === "delete-rehearsal-army");
  const browser = { observe: () => ({ selection: { army: { id: 99 } } }), tap: vi.fn(), click: vi.fn() };
  expect(await step.play({ browser })).toEqual({ armyId: undefined, selected: false });
  expect(browser.tap).not.toHaveBeenCalled();
  expect(browser.click).not.toHaveBeenCalled();
});

it("requires the first army choice to use programs prepared before the press", () => {
  const step = STEP_SETS["lab-way-down"].steps.find(({ name }) => name === "pick-army");
  const check = (at) =>
    step.verify({ played: { army: "1" }, window: { from: 10, to: 20 }, probe: { pipelineLabels: [[at, "mesh"]] } });
  expect(check(9).status).toBe("completed");
  expect(check(10).status).toBe("failed");
  expect(check(20).status).toBe("completed");
});

describe("lab-hud-devices", () => {
  const steps = STEP_SETS["lab-hud-devices"].steps;
  const share = (map) => ({ played: {}, mapShare: () => ({ canvas: true, map }) });

  it("holds the map to the least share the phone panel's cap keeps", () => {
    expect(MAP_LEAST_SHARE).toBe(HUD_MAP_LEAST_SHARE);
  });

  it("fails a state that leaves the map under its least share", () => {
    const menu = steps.find((step) => step.name === "menu").verify;
    expect(menu(share(24.9)).status).toBe("failed");
    expect(menu(share(25)).status).toBe("completed");
    expect(menu({ played: {}, mapShare: () => ({ canvas: false, map: 0 }) }).status).toBe("blocked");
  });

  const chatPage = (presses, docked = false, menu = true) => {
    const { document } = new JSDOM(
      `<main>${docked ? "<button data-chat-strip></button>" : ""}${menu ? '<button data-place-key="menu"></button>' : ""}</main>`,
    ).window;
    const pane = () => document.querySelector("[data-chat-pane]");
    const open = () => {
      document.body.insertAdjacentHTML(
        "beforeend",
        `<section data-chat-pane><input><button aria-label="${words.close}"></button></section>`,
      );
      pane()
        .querySelector("button")
        .addEventListener("click", () => pane().remove());
    };
    document.querySelector("[data-chat-strip]")?.addEventListener("click", () => (pane() ? pane().remove() : open()));
    return {
      read: (expression) => {
        const value = runInNewContext(expression, { document });
        return typeof value === "string" ? JSON.parse(value) : value;
      },
      run: ([verb, target, value]) => {
        if (verb === "fill") {
          document.querySelector(target).value = value;
          return;
        }
        presses.push([verb, target]);
        document.querySelector(target).click();
      },
      tapPlace: (word) => {
        presses.push(["place", word]);
        if (word === words.chatWord) open();
      },
    };
  };

  it("asks of Chat that it opens, takes what is written and closes back to the match", async () => {
    const chat = steps.find((step) => step.name === "chat");
    setViewport({ width: 390, height: 844 });
    try {
      const browser = {
        ...chatPage([]),
        press: () => undefined,
      };
      const played = await chat.play({ browser });
      expect(chat.verify({ played }).status).toBe("completed");
      expect(chat.verify({ played: { ...played, opened: false } }).status).toBe("failed");
      expect(chat.verify({ played: { ...played, written: "" } }).status).toBe("failed");
      const close = steps.find((step) => step.name === "close-chat");
      const closed = await close.play({ browser });
      expect((await close.verify({ ...share(60), played: closed })).status).toBe("completed");
      expect((await close.verify({ ...share(24), played: closed })).status).toBe("failed");
      expect((await close.verify({ played: { closed: false } })).status).toBe("failed");
    } finally {
      setViewport({ width: 1920, height: 1080 });
    }
  });

  const pressesOf = async (viewport, chatLeavesMap, menu = !chatLeavesMap) => {
    const presses = [];
    const browser = {
      ...chatPage(presses, chatLeavesMap, menu),
      press: () => undefined,
      hudLayout: () => ({ parts: Object.fromEntries(presses.map((press) => [press.join(" "), {}])) }),
    };
    setViewport(viewport);
    vi.useFakeTimers();
    try {
      for (const name of ["chat", "close-chat", "menu"]) {
        const step = steps.find((step) => step.name === name);
        const playing = step.play({ browser });
        await vi.runAllTimersAsync();
        const played = (await playing) ?? {};
        const mapShare = vi.fn(share(60).mapShare);
        expect((await step.verify({ played, mapShare })).status).toBe("completed");
        expect(mapShare).toHaveBeenCalledTimes(name === "chat" && !chatLeavesMap ? 0 : 1);
      }
      return presses;
    } finally {
      vi.useRealTimers();
      setViewport({ width: 1920, height: 1080 });
    }
  };

  it("opens a desktop's Chat and Settings directly, and a phone's Chat and Menu, by their places", async () => {
    expect(await pressesOf({ width: 1920, height: 1080 }, true)).toEqual([
      ["click", "[data-chat-strip]"],
      ["place", words.settingsWord],
    ]);
    expect(await pressesOf({ width: 820, height: 1180 }, false, false)).toEqual([
      ["place", words.chatWord],
      ["place", words.settingsWord],
    ]);
    expect(await pressesOf({ width: 390, height: 844 }, false)).toEqual([
      ["place", words.chatWord],
      ["place", words.menu],
    ]);
  });
});

it("the camp fight proof requires both counts clear of the forecast and the desktop camera still", () => {
  const verify = STEP_SETS["lab-camp-fight"].steps.find((step) => step.name === "open-the-fight").verify;
  const camera = { col: 1, row: 2 };
  const before = { campToken: [0, 180], camera };
  const after = {
    camera,
    counts: ["4,015", "999"],
    fight: { attacks: true, canAttack: true, sides: [] },
    sheet: null,
    buttons: [],
  };
  expect(verify({ played: { before, after: { ...after, counts: ["999"] } } }).status).toBe("failed");
  expect(verify({ played: { before, after: { ...after, camera: { col: 5, row: 6 } } } }).status).toBe("failed");
  expect(verify({ played: { before, after } }).status).toBe("completed");
});

it("requires an opened army panel and no retired LORDS controls", () => {
  const verify = STEP_SETS["lab-no-lords"].steps[1].verify;
  const panel = { army: "1,498 Knights", sheet: "1,498 Knights" };
  expect(verify({ played: { panel, controls: [] } }).status).toBe("completed");
  expect(verify({ played: { panel, controls: ["Refill"] } }).status).toBe("failed");
  expect(verify({ played: { panel: { army: "1,498 Knights" }, controls: [] } }).status).toBe("failed");
});

it("requires an unread note to wait while the match stands, then to open on Home", () => {
  const { steps } = STEP_SETS["lab-whats-new"];
  const seen = { scene: "map", rendered: "map", drawnMsAgo: 16, place: "Map", playable: true };
  const verdictOf = (name, played) => steps.find((each) => each.name === name).verify({ seen, played }).status;
  expect(verdictOf("note-on-home", { lines: ["title", "summary"] })).toBe("completed");
  expect(verdictOf("note-on-home", { lines: null })).toBe("failed");
  expect(verdictOf("note-waits-in-the-match", { onMap: true, opened: null })).toBe("completed");
  expect(verdictOf("note-waits-in-the-match", { onMap: true, opened: "a window" })).toBe("failed");
});

it("requires the selected Aspect in both the founding command and its membership result", () => {
  const verify = STEP_SETS["lab-aspect-settle"].steps[0].verify;
  const choice = { sent: 0, choices: aspects.map(({ name }) => ({ name, open: true })), opensOnRealm: true };
  const seen = { scene: "map", rendered: "map", drawnMsAgo: 16, place: "Map", playable: true };
  const order = { name: ordersOfAspect(3)[0].fullOrderName, order: "3" };
  const release = JSON.parse(
    readFileSync(
      new URL("../../../../contracts/l3/world-native/schema/release-definition.json", import.meta.url),
      "utf8",
    ),
  );
  const startRows = [
    ...release.definition.settlement.realms.resources.map(({ resource_type, amount }) => [resource_type, amount]),
    [38, "0"],
  ].map(([resource_type, balance]) => ({ model: "ResourceBalance", value: { resource_type, balance } }));
  const founded = {
    command: { span: ["10", "1", "0", "3"] },
    answered: [
      { model: "HomeAspect", value: { home: 7, aspect: 3 } },
      { model: "AspectMembers", value: { aspect: 3, members: 1 } },
      ...startRows,
    ],
  };
  const deploy = { sheet: "Deploy", offered: true, notice: null };
  const answering = (answered) => ({ seen, played: { order, ...choice, deploy, founded: [{ ...founded, answered }] } });
  expect(verify({ seen, played: { order, ...choice, deploy, founded: [founded] } }).status).toBe("completed");
  expect(verify({ seen, played: { order, ...choice, sent: 1, deploy, founded: [founded] } }).status).toBe("failed");
  expect(verify({ seen, played: { order, ...choice, deploy, founded: [] } }).status).toBe("failed");
  const played = { order, ...choice, deploy, founded: [founded] };
  expect(verify({ seen, played: { ...played, opensOnRealm: false } }).status).toBe("failed");
  expect(verify({ seen: { ...seen, rendered: "hex" }, played }).status).toBe("failed");
  for (const shown of [
    undefined,
    { sheet: null, offered: false, notice: null },
    { sheet: "Deploy", offered: false, notice: "No troops at home" },
    { sheet: "Deploy", offered: true, notice: "No troops at home · in 10s" },
  ])
    expect(verify({ seen, played: { order, ...choice, deploy: shown, founded: [founded] } }).status).toBe("failed");
  expect(verify(answering([])).status).toBe("failed");
  expect(
    verify({
      seen,
      played: { order, ...choice, deploy, founded: [{ ...founded, command: { span: ["10", "1", "0", "2"] } }] },
    }).status,
  ).toBe("failed");
  expect(verify(answering([{ model: "HomeAspect", value: { home: 7, aspect: 2 } }, founded.answered[1]])).status).toBe(
    "failed",
  );
  expect(verify(answering(founded.answered.filter(({ model }) => model !== "ResourceBalance"))).status).toBe("failed");
  expect(
    verify(
      answering(
        founded.answered.map((row) =>
          row.model === "ResourceBalance" && row.value.resource_type === 26
            ? { ...row, value: { ...row.value, balance: "0" } }
            : row,
        ),
      ),
    ).status,
  ).toBe("failed");
  for (const army of ["ExplorerTroops", "RealmSlot", "ArmyDay"])
    expect(verify(answering([...founded.answered, { model: army, value: { explorer_id: 201 } }])).status).toBe(
      "failed",
    );
});

it("requires one quest command, its exact receipt, both balances credited by it whatever they held, and the collected UI", () => {
  const verify = STEP_SETS["lab-daily-quest"].steps[1].verify;
  const sent = {
    command: { fields: { home: "7", day: "0" } },
    answered: [
      { model: "LaborGrant", value: { home: "7", day: "0", amount: "1000000000000", essence: "1000000000000" } },
      { model: "ResourceBalance", value: { resource_type: 23, balance: "1500000000000" } },
      { model: "ResourceBalance", value: { resource_type: 38, balance: "1000000000000" } },
    ],
    before: [null, { balance: "500000000000" }, null],
  };
  const played = { ready: { collect: true }, collected: true, grants: [sent] };
  expect(verify({ played }).status).toBe("completed");
  const produced = {
    ...sent,
    answered: [
      sent.answered[0],
      { model: "ResourceBalance", value: { resource_type: 23, balance: "1777000000000" } },
      { model: "ResourceBalance", value: { resource_type: 38, balance: "1000000000000" } },
    ],
    before: [null, { balance: "777000000000" }, null],
  };
  expect(verify({ played: { ...played, grants: [produced] } }).status).toBe("completed");
  for (const failed of [
    { ...played, collected: false },
    { ...played, grants: [] },
    { ...played, grants: [sent, sent] },
    { ...played, grants: [{ ...sent, command: { fields: { home: "8", day: "0" } } }] },
    { ...played, grants: [{ ...sent, command: { fields: { home: "7", day: "1" } } }] },
    { ...played, grants: [{ ...sent, answered: sent.answered.slice(0, 1) }] },
    {
      ...played,
      grants: [
        {
          ...sent,
          answered: [
            { ...sent.answered[0], value: { ...sent.answered[0].value, essence: "0" } },
            ...sent.answered.slice(1),
          ],
        },
      ],
    },
  ])
    expect(verify({ played: failed }).status).toBe("failed");
});

it("reports the failed Oath capacity assertion without trying to time a missing result", async () => {
  const step = STEP_SETS["lab-oath-slots"].steps.find(({ name }) => name === "deploy-with-oath-slots");
  await expect(
    step.verify({
      played: {},
      probe: {},
      window: { from: 0 },
      actionLatency: {
        chainAnswers: [{ kind: "CreateExplorer", answered: [{ model: "ArmyProgress", value: { oath_slots: 1 } }] }],
      },
    }),
  ).resolves.toMatchObject({ status: "failed", reason: "The new army did not take the realm's two Oath slots" });
});

describe("the supply post's steps", () => {
  const steps = STEP_SETS["lab-supply-post"].steps;
  const open = steps.find(({ name }) => name === "open-supply-post");
  const sheet = wordAt("supplyPost.title");
  const listing = (count) =>
    `${sheet}${wordAt("supplyPost.inRange")}${wordTemplateAt("supplyPost.beside", [String(count)])}`;

  it("passes a post that lists the army beside it, then reinforces it from the map as the realm does", () => {
    const shown = (text) => ({ found: true, state: { sheet, text } });
    expect(open.verify({ played: { found: false } }).status).toBe("failed");
    expect(open.verify({ played: shown(listing(0)) }).status).toBe("failed");
    expect(open.verify({ played: shown(listing(1)) }).status).toBe("completed");
    expect(steps.map(({ name }) => name)).toEqual([
      "enter-on-map",
      "pick-army",
      "open-supply-post",
      "pick-army-again",
      "open-supply-post-with-army",
      "open-reinforce",
      "reinforce-from-outpost",
    ]);
  });

  it("passes a click on the post with the army picked only when the post opens and lists that army", () => {
    const fromArmy = steps.find(({ name }) => name === "open-supply-post-with-army");
    const listed = { sheet, text: listing(1) };
    expect(fromArmy.verify({ played: { found: true, picked: null, state: listed } }).status).toBe("failed");
    expect(
      fromArmy.verify({ played: { found: false, picked: 201, state: { sheet: "Army 1", text: "" } } }).status,
    ).toBe("failed");
    expect(fromArmy.verify({ played: { found: true, picked: 201, state: listed } }).status).toBe("completed");
  });
});

describe("the Season 1 rehearsal", () => {
  const steps = STEP_SETS["s1-rehearsal"].steps;
  const step = (name) => steps.find((candidate) => candidate.name === name);

  it("tells a step whose page sent nothing from one the chain refused", () => {
    const refused = { hash: "0x1", confirmed: true, succeeded: false, rejection: "out of gas", applied: false };
    expect(step("build-barracks").verify({ played: { receipts: [] } })).toMatchObject({
      status: "failed",
      reason: "the page sent 0 of the step's 1 actions",
    });
    expect(step("build-barracks").verify({ played: { receipts: [refused] } })).toMatchObject({
      status: "failed",
      reason: "the chain did not apply every action the step sent",
    });
  });

  it("refuses an Oath pick that offers a Redraw while the game's rules turn RerollOath off", async () => {
    const shown = ["[data-oath-pick]", "[data-reroll-oath]"];
    const browser = {
      read: (expression) => {
        if (expression.includes("__eternumFragmentSpends")) return ["BuySeal", "BuyItem"];
        return shown.some((selector) => expression.includes(selector)) ? { offset: [0, 0] } : null;
      },
      tap: vi.fn(),
    };
    const answer = step("answer-a-standing-oath");
    const played = await answer.play({ browser, extraScreenshot: () => null });
    expect(answer.verify({ played })).toMatchObject({
      status: "failed",
      reason: "the Oath pick offers a Redraw the game's rules turn off",
    });
    expect(browser.tap).not.toHaveBeenCalled();
  });

  it("copies the host's invite link and takes the host's Aspect from the page's own line, once it shows", async () => {
    const game = "https://play.dev-realms.party/g/0x1/7/map";
    const link = "https://play.dev-realms.party/s/MRGHT234?via=system";
    const startsIn = wordTemplateAt("referrals.startsIn", ["Prowess"]);
    const opened = [];
    let lineReads = 0;
    let coverReads = 0;
    const browser = {
      run: ([command, url]) => command === "open" && opened.push(url),
      read: (expression) => {
        if (expression.includes("location.href")) return game;
        if (expression.includes(JSON.stringify(OPEN_PLACE))) return coverReads++ ? "/referrals" : false;
        if (expression.includes("JSON.stringify(window.__copiedInvite")) return link;
        if (expression.includes("textContent ?? null")) return lineReads++ ? `reward${startsIn}` : "reward";
        if (expression.includes(`^${wordAt("referrals.invite")}$`)) return coverReads > 1 && { offset: [1, 2] };
        if (expression.includes(`^${wordAt("invite.copy")}$`)) return { offset: [3, 4] };
        return null;
      },
      tap: vi.fn(),
      observe: () => ({ playable: true }),
    };
    const played = await step("copy-the-invite-link").play({ browser, extraScreenshot: () => null });
    expect(played).toEqual({ lines: `reward${startsIn}`, aspect: "Prowess", link });
    expect(opened).toEqual(["https://play.dev-realms.party/referrals", game]);
    expect(browser.tap.mock.calls).toEqual([[[1, 2]], [[3, 4]]]);
  });

  it("names in the agents' guide the win the rehearsal forecasts", () => {
    expect(readFileSync(new URL("../../AGENTS.md", import.meta.url), "utf8").replace(/\s+/g, " ")).toContain(
      `forecasts a win ("${words.fight.willWin}")`,
    );
  });

  it("completes an action only when every receipt it sent came back applied", () => {
    const verify = step("build-barracks").verify;
    const applied = { operation: "build", hash: "0x1", applied: true };
    const refused = { operation: "build", hash: "0x2", applied: false, why: "refused: no labor" };
    expect(verify({ played: { receipts: [applied] } }).status).toBe("completed");
    expect(verify({ played: { receipts: [applied, refused] } }).status).toBe("failed");
    expect(verify({ played: { receipts: [] } }).status).toBe("failed");
  });

  it("blocks what the game does not offer yet, and passes what an earlier run already did in this game", () => {
    expect(
      step("enter-the-deep").verify({
        played: { blocked: "the Spire offers no Ethereal III row: its depth is not researched" },
      }),
    ).toMatchObject({ status: "blocked" });
    expect(
      step("found-the-host-realm").verify({ played: { already: "the host founded in this game earlier" } }).status,
    ).toBe("completed");
  });
});

describe("a place pressed in the testnet game (s1-testnet)", () => {
  const surface = layerName(0);
  const realm = wordAt("realm");
  const page = () => {
    const { document } = new JSDOM("<main></main>").window;
    const drawTheListOfViews = () =>
      document.body.insertAdjacentHTML(
        "beforeend",
        `<div role="tablist"><button role="tab" aria-label="${surface}">${surface}</button></div>`,
      );
    const drawTheHud = () => {
      document.body.insertAdjacentHTML(
        "beforeend",
        `<div data-place-switch><button aria-label="${realm}">${realm}</button><button data-place-pill aria-expanded="false" aria-label="${wordAt("mapView")}, ${surface}">${surface}</button></div>`,
      );
      document.querySelector("[data-place-pill]").addEventListener("click", () => setTimeout(drawTheListOfViews, 700));
    };
    setTimeout(drawTheHud, 500);
    let place = realm;
    const pressed = [];
    const press = (selector) => (name) => {
      const control = [...document.querySelectorAll(selector)].find((each) => each.getAttribute("aria-label") === name);
      if (!control) throw new Error(`No element found: ${name}`);
      pressed.push(name);
      if (name === surface) place = surface;
    };
    const scene = () => (place === surface ? "map" : "hex");
    const browser = {
      read: (expression) => {
        const value = runInNewContext(expression, { document });
        return typeof value === "string" ? JSON.parse(value) : value;
      },
      click: press("button:not([role])"),
      clickTab: press('[role="tab"]'),
      observe: () => ({ playable: true, scene: scene(), rendered: scene(), drawnMsAgo: 16, place, timeOrigin: 1 }),
    };
    return { browser, pressed };
  };

  it("presses the Surface row of the list of views once the HUD and then the opened pill have drawn it, and arrives on the map", async () => {
    const { browser, pressed } = page();
    const step = STEP_SETS["s1-testnet"].steps.find(({ name }) => name === "host-on-map");
    const played = await step.play({ browser });
    expect(pressed).toEqual([surface]);
    expect(played).toEqual({ presses: 1, reloaded: false });
  }, 15_000);
});

describe("the realm world's deploy sheet (lab-realm-world)", () => {
  const step = STEP_SETS["lab-realm-world"].steps.find(({ name }) => name === "deploy-sheet");
  const surface = layerName(0);
  const deploy = wordAt("deployWord");
  const page = (hasSlot = true) => {
    const { document } = new JSDOM(`<button role="tab" aria-label="${surface}"></button>`).window;
    const clicked = [];
    const browser = {
      press: () => {},
      observe: () =>
        clicked.includes(surface) ? onTheMap : { ...onTheMap, scene: "hex", rendered: "hex", place: wordAt("realm") },
      clickTab: (name) => {
        clicked.push(name);
        if (hasSlot && name === surface)
          document.body.insertAdjacentHTML(
            "beforeend",
            `<div role="navigation"><button aria-label="${deploy}"></button></div>`,
          );
      },
      read: (expression) => {
        const value = runInNewContext(expression, { document, innerWidth: 1920 });
        return typeof value === "string" ? JSON.parse(value) : value;
      },
      click: (name) => {
        clicked.push(name);
        if (name !== deploy || !document.querySelector(`[role="navigation"] button[aria-label="${deploy}"]`)) return;
        document.body.insertAdjacentHTML(
          "beforeend",
          `<section data-kit-sheet aria-label="${deploy}">
            <div aria-label="Troop type"><button aria-label="Knights"></button><button aria-label="Archers"></button><button aria-label="Scouts"></button></div>
            <div data-size-row=""><input type="range" /></div>
            <button aria-label="${deploy}"></button>
          </section>`,
        );
        document.querySelector("[data-kit-sheet]").getBoundingClientRect = () => ({ left: 1500 });
      },
    };
    return { browser, clicked };
  };

  it("returns to the Surface before opening Deploy from a free slot", async () => {
    const { browser, clicked } = page();
    const played = await step.play({ browser, extraScreenshot: () => "deploy.jpg" });
    expect(clicked).toEqual([surface, deploy]);
    expect(played.deployHud).toEqual({
      troopCards: ["Knights", "Archers", "Scouts"],
      hasSize: true,
      deployEnabled: true,
      inRightRail: true,
    });
    expect(step.verify({ played }).status).toBe("completed");
  });

  it("names the Deploy it waited for when the dock never draws it", async () => {
    const { browser, clicked } = page(false);
    vi.useFakeTimers();
    try {
      const refused = expect(step.play({ browser, extraScreenshot: () => "deploy.jpg" })).rejects.toThrow(
        `No ${wordAt("deployWord")} drawn to press`,
      );
      await vi.runAllTimersAsync();
      await refused;
    } finally {
      vi.useRealTimers();
    }
    expect(clicked).toEqual([surface]);
  });
});

it("the panels proof ends on Settings open at its Quality row", () => {
  const step = STEP_SETS["lab-panels"].steps.at(-1);
  expect(step.name).toBe("panel-settings");
  const played = { rows: ["Quality", "Reduced motion"], qualities: ["Low", "Balanced", "High"] };
  expect(step.verify({ played }).status).toBe("completed");
  expect(step.verify({ played: { rows: [], qualities: [] } }).status).toBe("failed");
});

describe("lab-high-ground", () => {
  const verify = (name) => STEP_SETS["lab-high-ground"].steps.find((step) => step.name === name).verify;
  const plate = { layer: "route", lowest: 0.01, highest: 0.05 };

  it("fails lit tiles that offer nothing to explore, so no plate on the fog's floor is measured", () => {
    expect(verify("lit-tiles-on-ground")({ played: { plates: [plate], explores: 2 } }).status).toBe("completed");
    expect(verify("lit-tiles-on-ground")({ played: { plates: [plate], explores: 0 } }).status).toBe("failed");
  });

  it("fails an army under its ground or over it, and a page that reports none", () => {
    const standing = (overGround) => verify("army-on-ground")({ played: { armies: [{ entityId: 1, overGround }] } });
    expect(standing(0.03).status).toBe("completed");
    expect(standing(-0.2).status).toBe("failed");
    expect(standing(0.3).status).toBe("failed");
    expect(verify("army-on-ground")({ played: { armies: null } }).status).toBe("failed");
  });
});

it("cuts an Equip into its phases from the page's marks, and times it from the press to the card drawn equipped", () => {
  const marks = { pressed: 1_000, account: 1_400, attached: 9_400, sent: 9_700, applied: 10_900, shown: 24_900 };
  expect(equipSegments({ pressedAt: 990, wornAt: 24_950, marks })).toEqual({
    accountMs: 400,
    gameClientMs: 8_000,
    sendMs: 300,
    confirmMs: 1_200,
    shownMs: 14_000,
    pressToWornMs: 23_960,
    failed: false,
  });
  expect(equipSegments({ pressedAt: 990, wornAt: null, marks: { pressed: 1_000, failed: 2_000 } })).toMatchObject({
    accountMs: null,
    pressToWornMs: null,
    failed: true,
  });
});

describe("a place pressed under a standing popup", () => {
  const openRealm = STEP_SETS["frame-census"].steps.find((step) => step.name === "open-realm");

  it("declines the popup, then presses the place, as the popup hides the place from the page's buttons", async () => {
    const dom = new JSDOM(
      `<main><button>${wordAt("realm")}</button></main><section role="dialog" data-message="invite-popup"><button>Not now</button></section>`,
      { runScripts: "outside-only" },
    );
    const popup = () => dom.window.document.querySelector("[data-message]");
    let seen = { ...onTheMap, playable: true, timeOrigin: 1 };
    const presses = [];
    const browser = {
      read: (expression) => JSON.parse(dom.window.eval(expression)),
      observe: () => seen,
      press: (key) => {
        presses.push(key);
        popup()?.remove();
      },
      click: (name) => {
        if (popup()) throw new Error(`none match name "${name}"`);
        presses.push(name);
        seen = { ...seen, scene: "hex", rendered: "hex", place: wordAt("realm") };
      },
    };
    vi.useFakeTimers();
    try {
      const playing = openRealm.play({ browser });
      await vi.runAllTimersAsync();
      expect(await playing).toEqual({ presses: 1, reloaded: false });
    } finally {
      vi.useRealTimers();
    }
    expect(presses).toEqual(["Escape", wordAt("realm")]);
  });
});

describe("the frame census", () => {
  const census = STEP_SETS["frame-census"].steps.find(({ name }) => name === "map-census");
  const PARTS = [
    { id: "child:16", label: "16:Group:terrain" },
    { id: "output", label: "tone map and sRGB output pass", ownDraws: 1 },
    { id: "pixel", label: "pixel ratio x0.8", ownDraws: 0 },
  ];
  const playWithOutputOffDrawing = async (draws) => {
    const frames = [
      { frameMs: 120, draws: 100 },
      { frameMs: 10, draws: 40 },
      { frameMs: 120, draws: 100 },
      { frameMs: 16, draws },
      { frameMs: 120, draws: 100 },
      { frameMs: 84, draws: 100 },
      { frameMs: 120, draws: 100 },
    ];
    const browser = { read: (expression) => (expression.includes(".parts()") ? PARTS : true) };
    const devTools = { send: async () => ({ result: { value: { cpuMs: 5, ...frames.shift() } } }) };
    return census.play({ browser, devTools });
  };

  it("ranks a switch that drew only its own draws less, and leaves out one whose frame lost other parts", async () => {
    const own = await playWithOutputOffDrawing(99);
    expect(own.parts.map((part) => [part.label, part.savedMs])).toEqual([
      ["16:Group:terrain", 110],
      ["tone map and sRGB output pass", 104],
      ["pixel ratio x0.8", 36],
    ]);
    expect(own.unweighed).toEqual([]);

    const lost = await playWithOutputOffDrawing(2);
    expect(lost.parts.map((part) => part.label)).toEqual(["16:Group:terrain", "pixel ratio x0.8"]);
    expect(lost.unweighed).toMatchObject([
      { label: "tone map and sRGB output pass", on: { draws: 100 }, off: { draws: 2 } },
    ]);
  });
});

describe("a card below the fold of a drawn sheet", () => {
  const pageWithCardAt = (top, left) => {
    const dom = new JSDOM('<div id="room" style="overflow-y: clip"><button id="card"></button></div>', {
      runScripts: "outside-only",
    });
    let scrolled = 0;
    const boxOf = (left, from, width, height) => () => ({
      left,
      top: from(),
      width,
      height,
      right: left + width,
      bottom: from() + height,
    });
    const find = (id) => dom.window.document.getElementById(id);
    find("room").getBoundingClientRect = boxOf(100, () => 100, 200, 400);
    find("card").getBoundingClientRect = boxOf(120, () => top - scrolled, 80, 90);
    if (left !== undefined) {
      find("room").style.overflowX = "clip";
      find("card").getBoundingClientRect = () => boxOf(left - scrolled, () => top, 80, 90)();
    }
    const wheel = vi.fn((_from, distance) => (scrolled += distance));
    return { wheel, read: (expression) => JSON.parse(dom.window.eval(expression)) };
  };

  it("is wheeled into view from inside its sheet, and read where it then stands", async () => {
    const browser = pageWithCardAt(700);
    const card = await wheelIntoView(browser, "#card");
    expect(browser.wheel.mock.calls).toEqual([[[200 - 512, 300 - 384], 290]]);
    expect(card.region).toEqual({ left: 120, top: 410, width: 80, height: 90 });
  });

  it("wheels back along a shelf to reach a card clipped on its left", async () => {
    const browser = pageWithCardAt(200, -80);
    const card = await wheelIntoView(browser, "#card");
    expect(browser.wheel.mock.calls).toEqual([[[200 - 512, 300 - 384], -180]]);
    expect(card.region.left).toBe(100);
  });

  it("is left alone when it already shows whole", async () => {
    const browser = pageWithCardAt(200);
    expect((await wheelIntoView(browser, "#card")).region.top).toBe(200);
    expect(browser.wheel).not.toHaveBeenCalled();
  });
});

describe.each(Object.entries(PHONE_GRAPHICS_BUDGET.heldMb))("what a phone holds %s", (when, budgetMb) => {
  const held = (megabytes, { isPhone = true, unpacksToBc7 = false } = {}) =>
    faultInWhatAPhoneHolds(when, { isPhone, unpacksToBc7, bytes: megabytes * 1024 * 1024 });

  it("may fill its budget", () => {
    expect(held(budgetMb)).toBeNull();
  });

  it("is refused over the budget, with the figure", () => {
    expect(held(budgetMb + 1)).toBe(
      `a phone holds ${budgetMb + 1} MB on the graphics chip ${when}, over ${budgetMb} MB`,
    );
  });

  it("may hold what BC7 adds on a card that unpacks to it, and no more", () => {
    const onThisCardMb = budgetMb + PHONE_GRAPHICS_BUDGET.bc7AddsMb;
    expect(held(onThisCardMb, { unpacksToBc7: true })).toBeNull();
    expect(held(onThisCardMb + 1, { unpacksToBc7: true })).toBe(
      `a phone holds ${onThisCardMb + 1} MB on the graphics chip ${when}, over ${budgetMb} MB and the ${PHONE_GRAPHICS_BUDGET.bc7AddsMb} MB this card's BC7 pictures add`,
    );
  });

  it("is refused when the client says nothing", () => {
    expect(held(0)).toBe(`the client did not report what it holds on the graphics chip ${when}`);
  });

  it("is not asked of a computer", () => {
    expect(held(900, { isPhone: false })).toBeNull();
  });
});

describe("interface pictures behind the first screen", () => {
  const play = { url: "/images/avatars/04.png", start: 300, end: 900 };

  it("finds no fault when those asked for were there before it lifted", () => {
    const askedLater = { url: "/images/kit/coins.webp", start: 1100, end: 1300 };
    expect(faultAsTheScreenLifted(1000, [play, askedLater])).toBeNull();
  });

  it("names a picture that came after the first screen lifted", () => {
    expect(faultAsTheScreenLifted(800, [play])).toBe(
      "the first screen lifted before 1 of the pictures it asked for were there: /images/avatars/04.png",
    );
  });

  it("finds a fault when nothing was reported or loaded", () => {
    expect(faultAsTheScreenLifted(null, [play])).toBe("the client did not report when the first screen lifted");
    expect(faultAsTheScreenLifted(1000, [])).toBe("the page loaded no interface picture");
  });
});

describe("the places a player passes on the way to the game", () => {
  const opened = "place:opened-with:home,games,shop";
  const passed = [opened, "place:waited:gate"];
  const waitedFor = (place) => `the player waited for a place on the way to the game: ${place}`;

  it("finds no fault when only the gate was waited for", () => {
    expect(faultOnTheWayIn(passed)).toBeNull();
  });

  it("names Games when it was waited for, and a place waited for after a match", () => {
    expect(faultOnTheWayIn([opened, "place:waited:games"])).toBe(waitedFor("place:waited:games"));
    expect(faultOnTheWayIn([...passed, "place:waited:home"])).toBe(waitedFor("place:waited:home"));
  });

  it("lets a phone wait after a match for a place it gave back, but never for Home or Games", () => {
    const afterTheMatch = ["place:given-back", "place:waited:gate", "place:waited:skins"];
    expect(faultOnTheWayIn([...passed, ...afterTheMatch])).toBeNull();
    expect(faultOnTheWayIn([opened, "place:waited:skins", ...afterTheMatch])).toBe(waitedFor("place:waited:skins"));
    for (const kept of ["place:waited:home", "place:waited:games"])
      expect(faultOnTheWayIn([...passed, ...afterTheMatch, kept])).toBe(waitedFor(kept));
  });

  it("lets a phone wait for Games once a match over the budget gave it back, and only then", () => {
    const afterALargeMatch = ["place:given-back:over-budget", "place:waited:games"];
    expect(faultOnTheWayIn([...passed, ...afterALargeMatch])).toBeNull();
    expect(faultOnTheWayIn([...passed, "place:waited:games", ...afterALargeMatch])).toBe(
      waitedFor("place:waited:games"),
    );
    expect(faultOnTheWayIn([...passed, "place:given-back:over-budget", "place:waited:home"])).toBe(
      waitedFor("place:waited:home"),
    );
  });

  it("finds a fault when the first screen lifted before Games stood, however late Games was pressed", () => {
    expect(faultOnTheWayIn(["place:opened-with:home,shop", "place:waited:gate"])).toBe(
      "the first screen lifted before Games stood: place:opened-with:home,shop",
    );
  });

  it("finds a fault when the client does not report what stood", () => {
    expect(faultOnTheWayIn(["place:waited:gate"])).toBe(
      "the client did not report which places stood as the first screen lifted",
    );
  });
});
