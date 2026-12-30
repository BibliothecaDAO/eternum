import { Group, Scene } from "three";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { BACKEND_LOOKS } from "@/three/backend-looks";
import { GRAPHICS_QUALITIES, type GraphicsQuality } from "@/three/graphics-preferences";
import { settleGraphics } from "@/three/render-profile";
import { appScreen } from "@/testing/app-screen";
import { nonEmpty } from "@/testing/non-empty";
import { screen } from "@/testing/screen";
import { setWorldOrigin, worldOrigin } from "@/three/world-origin";
import * as pageNavigations from "@/utils/page-navigation";

import type { Pose } from "./camera-pose";
import PHONE_GRAPHICS_BUDGET from "../phone-graphics-budget.json";
import { Launcher } from "./launcher";
import type { Place, PlaceFiles } from "./place";
import { Travel } from "./travel";

const thatStays = <Files extends PlaceFiles>(
  files: Files,
  staysOnAPhone: NonNullable<PlaceFiles["staysOnAPhone"]> = "always",
): Files => Object.assign(files, { staysOnAPhone });

const REST: Pose = { target: [0, 0, 0], distance: 10, tilt: 60, turn: 0, fov: 40 };

const placeOf = (advance: () => void) => {
  const scene = new Scene();
  const load = vi.fn(async () => {});
  const built = vi.fn();
  const disposed = vi.fn();
  const shown = vi.fn();
  return {
    scene,
    built,
    disposed,
    shown,
    load,
    forget: vi.fn(),
    build: async () => {
      built();
      return {
        scene,
        stand: () => REST,
        shown,
        advance,
        dispose: disposed,
      };
    },
  } satisfies PlaceFiles & Record<string, unknown>;
};

beforeEach(() => {
  screen(true);
  settleGraphics({ look: BACKEND_LOOKS["webgl2-fallback"], compilesShadersSynchronously: false, isPhone: false });
});

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("draws the next place after a place failed in one frame", async () => {
  const told = vi.spyOn(console, "error").mockImplementation(() => {});
  const drawn: Scene[] = [];
  const launcher = new Launcher(appScreen(drawn), "/emblem.png");
  const failure = new Error("a shader build failed once");
  let frames = 0;
  const failing = placeOf(() => {
    frames += 1;
    if (frames > 1) throw failure;
  });
  const next = placeOf(() => {});
  await launcher.goTo(failing);
  await vi.waitFor(() => expect(told).toHaveBeenCalledWith("launcher_place_failed", failure));
  void launcher.goTo(next);
  await vi.waitFor(() => expect(drawn).toContain(next.scene));
  launcher.leaveLand();
});

const HALFWAY = "the place failed halfway";
const failOnce = () => {
  throw new Error(HALFWAY);
};

const settleOn = (device: "phone" | "computer", startingQuality: GraphicsQuality = "balanced") => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  settleGraphics({
    look: { ...BACKEND_LOOKS["webgl2-fallback"], startingQuality },
    compilesShadersSynchronously: false,
    isPhone: device === "phone",
  });
};

it("goes back to a place already seen at once, never loading or building it again", async () => {
  settleOn("computer");
  const drawn: Scene[] = [];
  const launcher = new Launcher(appScreen(drawn), "/emblem.png");
  const [home, shop] = [placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  await launcher.goTo(shop);
  await launcher.goTo(home);
  drawn.length = 0;
  await vi.waitFor(() => expect(drawn).toContain(home.scene));
  expect([home, shop].map(({ load }) => load.mock.calls.length)).toEqual([1, 1]);
  expect([home, shop].map(({ built }) => built.mock.calls.length)).toEqual([1, 1]);
  expect([home, shop].map(({ shown }) => shown.mock.calls.length)).toEqual([2, 1]);
  expect(home.disposed).not.toHaveBeenCalled();
  launcher.leaveLand();
  expect([home, shop].map(({ disposed }) => disposed.mock.calls.length)).toEqual([1, 1]);
});

it.each(GRAPHICS_QUALITIES)(
  "holds three places on a phone at %s, and never gives back the one that is on the screen",
  async (quality) => {
    settleOn("phone", quality);
    const launcher = new Launcher(appScreen([]), "/emblem.png");
    const [home, games] = [thatStays(placeOf(() => {})), thatStays(placeOf(() => {}))];
    const [shop, hall] = [placeOf(() => {}), placeOf(() => {})];
    await launcher.goTo(games);
    await launcher.goTo(home);
    await launcher.goTo(shop);
    await launcher.goTo(hall);
    expect([home, games, shop, hall].map(({ disposed }) => disposed.mock.calls.length)).toEqual([0, 1, 0, 0]);
    launcher.leaveLand();
  },
);

it("shows only the last place asked for when several are pressed in one travel", async () => {
  settleOn("computer");
  const drawn: Scene[] = [];
  const launcher = new Launcher(appScreen(drawn), "/emblem.png");
  const [home, shop, hall] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  const reached = await Promise.all([launcher.goTo(shop), launcher.goTo(hall), launcher.goTo(shop)]);
  expect(reached.map((place) => place?.scene ?? null)).toEqual([null, null, shop.scene]);
  expect(hall.built).not.toHaveBeenCalled();
  launcher.leaveLand();
});

it("builds once a place asked for twice behind the one that stands, then walked to while it is built", async () => {
  settleOn("phone");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [gate, meadow] = [placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(gate);
  let loaded = () => {};
  meadow.load.mockImplementationOnce(() => new Promise<void>((done) => (loaded = done)));
  let isFirstWanted = true;
  const first = launcher.buildBehind(meadow, () => isFirstWanted);
  await vi.waitFor(() => expect(meadow.load).toHaveBeenCalled());
  isFirstWanted = false;
  const second = launcher.buildBehind(meadow, () => true);
  const reached = launcher.goTo(meadow);
  loaded();
  expect((await reached)?.scene).toBe(meadow.scene);
  await Promise.all([first, second]);
  expect(meadow.built).toHaveBeenCalledTimes(1);
  launcher.leaveLand();
});

it("throws a place away when its build fails halfway, and builds it again when it is asked for again", async () => {
  settleOn("phone");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [gate, meadow] = [placeOf(() => {}), placeOf(vi.fn().mockImplementationOnce(failOnce))];
  await launcher.goTo(gate);
  await expect(launcher.buildBehind(meadow, () => true)).rejects.toThrow(HALFWAY);
  expect([gate, meadow].map(({ disposed }) => disposed.mock.calls.length)).toEqual([0, 1]);
  expect((await launcher.goTo(meadow))?.scene).toBe(meadow.scene);
  launcher.leaveLand();
});

const nearOf = (...places: ReturnType<typeof placeOf>[]) => places.map((files) => async () => files);

it("has the places near the one shown standing before they are asked for", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, shop, hall] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  await launcher.buildAhead(nearOf(shop, hall), () => false);
  expect(shop.load).not.toHaveBeenCalled();
  await launcher.buildAhead(nearOf(shop, hall), () => true);
  expect(shop.shown).not.toHaveBeenCalled();
  await launcher.goTo(shop);
  expect([shop, hall].map(({ built }) => built.mock.calls.length)).toEqual([1, 1]);
  expect(shop.shown).toHaveBeenCalledTimes(1);
  launcher.leaveLand();
  expect(hall.disposed).toHaveBeenCalledTimes(1);
});

it("builds a place behind the one that stands without leaving it", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, gate, meadow] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  await launcher.goTo(gate);
  await launcher.buildBehind(meadow, () => true);
  expect([home, gate, meadow].map(({ disposed }) => disposed.mock.calls.length)).toEqual([0, 0, 0]);
  expect(meadow.shown).not.toHaveBeenCalled();
  const covered = vi.fn();
  await launcher.goTo(meadow, { covered });
  expect([meadow.built.mock.calls.length, covered.mock.calls.length]).toEqual([1, 0]);
  launcher.leaveLand();
});

it("tells how far a place is when it is asked for while it is still being built behind another", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [gate, meadow] = [placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(gate);
  let loaded = () => {};
  meadow.load.mockImplementationOnce(() => new Promise<void>((done) => (loaded = done)));
  const behind = launcher.buildBehind(meadow, () => true);
  await vi.waitFor(() => expect(meadow.load).toHaveBeenCalled());
  const shares: number[] = [];
  const asked = launcher.goTo(meadow, { progressed: (share) => shares.push(share) });
  loaded();
  await Promise.all([asked, behind]);
  expect(shares.some((share) => share > 0.25 && share < 1)).toBe(true);
  expect(shares.at(-1)).toBe(1);
  expect(meadow.built).toHaveBeenCalledTimes(1);
  launcher.leaveLand();
});

it("builds once a place pressed while it was being built ahead", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, shop] = [placeOf(() => {}), thatStays(placeOf(() => {}))];
  await launcher.goTo(home);
  let isNear = true;
  let loaded = () => {};
  shop.load.mockImplementationOnce(() => new Promise<void>((done) => (loaded = done)));
  const ahead = launcher.buildAhead(nearOf(shop), () => isNear);
  await vi.waitFor(() => expect(shop.load).toHaveBeenCalled());
  isNear = false;
  const shares: number[] = [];
  const pressed = launcher.goTo(shop, { progressed: (share) => shares.push(share) });
  loaded();
  expect((await pressed)?.scene).toBe(shop.scene);
  await ahead;
  expect([shares[0], shares.at(-1)]).toEqual([0.25, 1]);
  expect(shop.built).toHaveBeenCalledTimes(1);
  launcher.leaveLand();
});

it.each([
  ["computer", [1, 1, 1], [0.08, 0.17, 0.25, 0.38, 0.5, 0.63, 0.75, 0.88, 1]],
  ["phone", [1, 1, 0], [0.13, 0.25, 0.44, 0.63, 0.81, 1]],
] as const)("has every place it can hold standing before the first one opens, on a %s", async (device, built, told) => {
  settleOn(device);
  const drawn: Scene[] = [];
  const launcher = new Launcher(appScreen(drawn), "/emblem.png");
  const places = [placeOf(() => {}), thatStays(placeOf(() => {})), placeOf(() => {})] as const;
  const shares: number[] = [];
  await launcher.prepareCovered(places, "home", (share) => shares.push(Math.round(share * 100) / 100));
  expect([shares, drawn]).toEqual([told, []]);
  await launcher.goTo(places[0]);
  await launcher.goTo(places[1]);
  expect(places.map((place) => place.built.mock.calls.length)).toEqual(built);
  expect(places.map((place) => place.load.mock.calls.length)).toEqual(built);
  launcher.leaveLand();
});

it("loads nothing again when the first screen comes back to places that still stand", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const places = [placeOf(() => {}), placeOf(() => {})] as const;
  await launcher.prepareCovered(places, "home", () => {});
  await launcher.goTo(places[0]);
  launcher.pause();
  const shares: number[] = [];
  await launcher.prepareCovered(places, "home", (share) => shares.push(share));
  expect(shares).toEqual([0.5, 1]);
  expect(places.map(({ load, built }) => [load.mock.calls.length, built.mock.calls.length])).toEqual([
    [1, 1],
    [1, 1],
  ]);
  launcher.leaveLand();
});

it("builds the places whose files are in while a slower one still loads", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, games, shop] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  let arrive = () => {};
  games.load.mockImplementationOnce(() => new Promise<void>((done) => (arrive = done)));
  const prepared = launcher.prepareCovered([home, games, shop], "home", () => {});
  await vi.waitFor(() => expect(shop.built).toHaveBeenCalledTimes(1));
  expect([home, games].map(({ built }) => built.mock.calls.length)).toEqual([1, 0]);
  arrive();
  await prepared;
  expect(games.built).toHaveBeenCalledTimes(1);
  launcher.leaveLand();
});

it("keeps Home and all its neighbours through the gate and a match, and gives everything back when it leaves", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const opening = Array.from({ length: 6 }, () => placeOf(() => {}));
  const gate = placeOf(() => {});
  await launcher.prepareCovered(opening, "home", () => {});
  await launcher.goTo(opening[0]!);
  await launcher.goTo(gate);
  launcher.pause();
  for (const files of [...opening, gate]) expect((await launcher.goTo(files))?.scene).toBe(files.scene);
  expect([...opening, gate].map(({ built }) => built.mock.calls.length)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  launcher.leaveLand();
  expect([...opening, gate].map(({ disposed }) => disposed.mock.calls.length)).toEqual([1, 1, 1, 1, 1, 1, 1]);
});

it("opens the first place when another could not be prepared", async () => {
  settleOn("computer");
  const refused = vi.spyOn(console, "error").mockImplementation(() => {});
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, shop, hall] = [placeOf(() => {}), placeOf(() => {}), placeOf(() => {})];
  shop.load.mockRejectedValueOnce(new Error("no answer"));
  await launcher.prepareCovered([home, shop, hall], "home", () => {});
  expect(refused.mock.calls.map(([name]) => name)).toEqual(["launcher_place_not_prepared"]);
  expect((await launcher.goTo(home))?.scene).toBe(home.scene);
  expect((await launcher.goTo(shop))?.scene).toBe(shop.scene);
  expect(hall.built).toHaveBeenCalledTimes(1);
  launcher.leaveLand();
});

it("loads a place once when it is pressed while it is being built ahead", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, shop] = [placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(home);
  const build = shop.build;
  let finish = () => {};
  const standing = new Promise<void>((done) => (finish = done));
  const building = vi.spyOn(shop, "build").mockImplementationOnce(async () => {
    await standing;
    return build();
  });
  const ahead = launcher.buildAhead(nearOf(shop), () => true);
  await vi.waitFor(() => expect(building).toHaveBeenCalled());
  const pressed = launcher.goTo(shop);
  finish();
  expect((await pressed)?.scene).toBe(shop.scene);
  await ahead;
  expect([shop.load, shop.built].map(({ mock }) => mock.calls.length)).toEqual([1, 1]);
  launcher.leaveLand();
});

it("builds no place ahead behind another on a phone, and gives none back for it", async () => {
  settleOn("phone");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, games] = [thatStays(placeOf(() => {})), thatStays(placeOf(() => {}))];
  const [shop, hall] = [placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(shop);
  await launcher.goTo(hall);
  await launcher.goTo(home);
  await launcher.buildAhead(nearOf(games), () => true);
  expect([games.built, shop.disposed, hall.disposed].map(({ mock }) => mock.calls.length)).toEqual([0, 0, 0]);
  launcher.leaveLand();
});

it("gives Home and Games back for a match on a phone that lost its graphics, and builds Games only when it is pressed", async () => {
  settleOn("phone");
  vi.spyOn(pageNavigations, "pageOpenedAfter").mockReturnValue("gpu-lost");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, games] = [thatStays(placeOf(() => {})), thatStays(placeOf(() => {}))];
  await launcher.prepareCovered([home, games], "home", () => {});
  expect([home, games].map(({ built }) => built.mock.calls.length)).toEqual([1, 0]);
  await launcher.goTo(home);
  await launcher.goTo(games);
  launcher.leaveLand();
  expect([home, games].map(({ disposed }) => disposed.mock.calls.length)).toEqual([1, 1]);
});

it("keeps Home and Games on a phone through a match, and gives back what was visited", async () => {
  settleOn("phone");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, games] = [thatStays(placeOf(() => {})), thatStays(placeOf(() => {}))];
  const gate = placeOf(() => {});
  await launcher.prepareCovered([home, games, gate], "home", () => {});
  await launcher.goTo(home);
  await launcher.goTo(games);
  await launcher.goTo(gate);
  launcher.leaveLand();
  await launcher.goTo(home);
  await launcher.goTo(games);
  expect([home, games, gate].map(({ built }) => built.mock.calls.length)).toEqual([1, 1, 1]);
  expect([home, games, gate].map(({ disposed }) => disposed.mock.calls.length)).toEqual([0, 0, 1]);
  launcher.pause();
});

const MB = 1024 * 1024;
const LINE_MB = PHONE_GRAPHICS_BUDGET.heldMb["as the mist lifts over a match"];

const phoneAfterAMatchOf = async (heldMb: number, quality: GraphicsQuality = "low", unpacksToBc7 = false) => {
  settleOn("phone", quality);
  const screen = appScreen([]);
  screen.renderer.hasFeature = (name) => unpacksToBc7 && name === "texture-compression-bc";
  const launcher = new Launcher(screen, "/emblem.png");
  const [home, games] = [
    thatStays(placeOf(() => {})),
    thatStays(
      placeOf(() => {}),
      "within the budget",
    ),
  ];
  const leaveAMatchOf = (mb: number) => {
    screen.renderer.info.memory.total = mb * MB;
    launcher.leaveLand();
  };
  await launcher.prepareCovered([home, games], "home", () => {});
  await launcher.goTo(home);
  leaveAMatchOf(heldMb);
  await launcher.goTo(home);
  await launcher.buildAhead(nearOf(games), () => true);
  const timesBuilt = () => [home, games].map(({ built }) => built.mock.calls.length);
  return { launcher, games, screen, leaveAMatchOf, timesBuilt };
};

it("keeps Games through a match that holds no more than the budget", async () => {
  const { launcher, games, timesBuilt } = await phoneAfterAMatchOf(LINE_MB);
  expect(games.disposed).not.toHaveBeenCalled();
  await launcher.goTo(games);
  expect(timesBuilt()).toEqual([1, 1]);
  launcher.pause();
});

it("gives Games back for a match over the budget, and builds it again only when it is pressed, telling how far", async () => {
  const { launcher, games, leaveAMatchOf, timesBuilt } = await phoneAfterAMatchOf(LINE_MB + 1);
  expect(games.disposed).toHaveBeenCalledTimes(1);
  leaveAMatchOf(LINE_MB);
  await launcher.buildAhead(nearOf(games), () => true);
  expect(timesBuilt()).toEqual([1, 1]);
  const shares: number[] = [];
  await launcher.goTo(games, { progressed: (share) => shares.push(share) });
  expect(timesBuilt()).toEqual([1, 2]);
  expect(shares).toEqual(shares.toSorted((left, right) => left - right));
  expect([shares[0], shares.at(-1)]).toEqual([0.25, 1]);
  launcher.pause();
});

it("frees the places that go before it holds the match to the budget", async () => {
  const { launcher, games, screen } = await phoneAfterAMatchOf(LINE_MB);
  const shop = placeOf(() => {});
  await launcher.goTo(shop);
  screen.renderer.info.memory.total = (LINE_MB + 20) * MB;
  shop.disposed.mockImplementation(() => (screen.renderer.info.memory.total = LINE_MB * MB));
  launcher.leaveLand();
  expect([shop, games].map(({ disposed }) => disposed.mock.calls.length)).toEqual([1, 0]);
});

it("allows a card that unpacks to BC7 what that adds, and no more", async () => {
  const onThisCardMb = LINE_MB + PHONE_GRAPHICS_BUDGET.bc7AddsMb;
  const { games, leaveAMatchOf, launcher } = await phoneAfterAMatchOf(onThisCardMb, "low", true);
  expect(games.disposed).not.toHaveBeenCalled();
  leaveAMatchOf(onThisCardMb + 1);
  expect(games.disposed).toHaveBeenCalledTimes(1);
  launcher.pause();
});

it("holds only Low to the match's budget", async () => {
  const { launcher, games, timesBuilt } = await phoneAfterAMatchOf(LINE_MB + 1, "balanced");
  await launcher.goTo(games);
  expect(timesBuilt()).toEqual([1, 1]);
  launcher.pause();
});

it("gives back a place never seen before the one just left", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [home, games, gate, ...far] = Array.from({ length: 8 }, () => placeOf(() => {}));
  await launcher.goTo(home!);
  await launcher.buildAhead(nearOf(games!, ...far), () => true);
  await launcher.goTo(games!);
  await launcher.goTo(gate!);
  await launcher.goTo(home!);
  expect(home!.built).toHaveBeenCalledTimes(1);
  expect(far.map(({ disposed }) => disposed.mock.calls.length)).toEqual([0, 0, 0, 0, 1]);
  launcher.leaveLand();
});

it("leaves the mist open when no place is drawn, as when a match was opened by its link", async () => {
  settleOn("computer");
  const screen = appScreen([]);
  const launcher = new Launcher(screen, "/emblem.png");
  await launcher.leavePlace();
  expect([screen.travel.rests, screen.travel.look.mist]).toEqual([true, 0]);
  await launcher.goTo(placeOf(() => {}));
  await launcher.leavePlace();
  expect([screen.travel.isCovered, screen.travel.look.mist]).toEqual([true, 1]);
  launcher.leaveLand();
});

it("lets the match open when it is ready before the gate stands", async () => {
  settleOn("computer");
  screen(true);
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [games, gate] = [placeOf(() => {}), placeOf(() => {})];
  let gateIsBuilt = () => {};
  const built = new Promise<void>((resolve) => (gateIsBuilt = resolve));
  const build = async () => {
    await built;
    return gate.build();
  };
  await launcher.goTo(games);
  const arrived = launcher.goTo({ ...gate, build });
  await vi.waitFor(() => expect(gate.load).toHaveBeenCalledTimes(1));
  const opened = vi.fn();
  void launcher.leavePlace().then(opened);
  gateIsBuilt();
  await arrived;
  await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
  launcher.leaveLand();
});

it("keeps the first place covered until everything it shows is drawn, and waits for no later place", async () => {
  const screen = appScreen([]);
  let isDrawn = () => {};
  screen.interface.drawnWhole = () => new Promise<void>((resolve) => (isDrawn = resolve));
  const launcher = new Launcher(screen, "/emblem.png");
  const [home, shop] = [placeOf(() => {}), placeOf(() => {})];
  const stood: Scene[] = [];
  const stands = ({ scene }: { scene: Scene }) => void stood.push(scene);
  const opened = vi.fn();
  const first = launcher.goTo(home, { stands }).then(opened);
  await vi.waitFor(() => expect(stood).toEqual([home.scene]));
  expect([screen.travel.isCovered, opened.mock.calls.length]).toEqual([true, 0]);
  isDrawn();
  await first;
  expect(screen.travel.isCovered).toBe(false);
  await launcher.goTo(shop, { stands });
  expect(stood).toEqual([home.scene, shop.scene]);
  launcher.leaveLand();
});

it("stops drawing behind the loading screen and resumes when the cover lifts", async () => {
  settleOn("phone");
  const screen = appScreen([]);
  const launcher = new Launcher(screen, "/emblem.png");
  const rendered = vi.spyOn(screen.interface, "renderCovered");
  try {
    await launcher.goTo(placeOf(() => {}));
    await launcher.waitInTheMist();
    await vi.waitFor(() => expect(rendered).toHaveBeenCalledWith("launcher"));
    document.documentElement.dataset.bootCover = "opening";
    rendered.mockClear();
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(rendered.mock.calls).toEqual([]);
    delete document.documentElement.dataset.bootCover;
    await vi.waitFor(() => expect(rendered).toHaveBeenCalledWith("launcher"));
  } finally {
    delete document.documentElement.dataset.bootCover;
    launcher.pause();
  }
});

it("draws the mist before the first screen lifts onto it", async () => {
  settleOn("phone");
  const screen = appScreen([]);
  let paint = () => {};
  screen.interface.nextPaint = () => new Promise((painted) => (paint = painted));
  const launcher = new Launcher(screen, "/emblem.png");
  const order: string[] = [];
  screen.interface.renderCovered = () => void order.push("mist");
  const lifted = launcher.waitInTheMist().then(() => order.push("lifted"));
  await vi.waitFor(() => expect(order[0]).toBe("mist"));
  expect(order).not.toContain("lifted");
  paint();
  await lifted;
  expect(order.at(-1)).toBe("lifted");
  launcher.pause();
});

const landWithStops = () => {
  const land = placeOf(() => {});
  const rests: Record<string, Pose> = { home: REST, skins: { ...REST, target: [20, 0, 0] }, spire: REST };
  let stoodAt = "home";
  const raised = vi.fn();
  let raising: Promise<void> = Promise.resolve();
  const holdRaising = () => {
    let finish = () => {};
    raising = new Promise<void>((done) => (finish = done));
    return finish;
  };
  const stops = {
    toRaise: ["skins"],
    raise: async (stop: string, breathe: () => Promise<void>) => {
      raised(stop);
      await raising;
      await breathe();
      return new Group();
    },
    drawUnseen: (stop: string, draw: (pose: Pose) => void) => draw(rests[stop]!),
    view: (stop: string) => ({ rest: rests[stop]! }),
    wear: () => {},
    standAt: (stop: string) => void (stoodAt = stop),
  };
  const build = async () => ({ ...(await land.build()), stops, stand: () => rests[stoodAt]! });
  return { files: { ...land, build }, built: land.built, raised, holdRaising, stoodAt: () => stoodAt };
};

const MATCH_ORIGIN = { col: 1_300_032, row: 100_032 };

it("stands land with more to lay on its own origin, wherever a match moved it", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const { files } = landWithStops();
  await launcher.goTo(files);
  const laidAround = worldOrigin();
  launcher.pause();
  setWorldOrigin(MATCH_ORIGIN);
  await launcher.goTo(files);
  expect(worldOrigin()).toEqual(laidAround);
  launcher.leaveLand();
});

it("leaves a match behind a place with nothing more to lay on the match's origin", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const [sea, meadow] = [placeOf(() => {}), placeOf(() => {})];
  await launcher.goTo(sea);
  const laidAround = worldOrigin();
  setWorldOrigin(MATCH_ORIGIN);
  await launcher.goTo(meadow);
  await launcher.goTo(sea);
  expect(worldOrigin()).toEqual(MATCH_ORIGIN);
  setWorldOrigin(laidAround);
  launcher.leaveLand();
});

const standOnStops = async (motionIsReduced = false) => {
  settleOn("computer");
  const screen = appScreen([]);
  Object.assign(screen, { travel: new Travel(() => motionIsReduced) });
  const launcher = new Launcher(screen, "/emblem.png");
  const land = landWithStops();
  await launcher.goTo(land.files);
  await vi.waitFor(() => expect(screen.travel.rests).toBe(true));
  return { launcher, screen, land };
};

it("flies between two stops of one land, with no mist and nothing built again", async () => {
  const { launcher, screen, land } = await standOnStops();
  const lands = vi.fn();
  await launcher.goTo(land.files, { stop: "skins", lands });
  expect([screen.travel.flownTo, screen.travel.look.mist, lands.mock.calls.length]).toEqual(["skins", 0, 0]);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));
  expect([screen.travel.rests, land.stoodAt(), land.built.mock.calls.length]).toEqual([true, "skins", 1]);
  await vi.waitFor(() => expect(lands).toHaveBeenCalledTimes(1));
  launcher.leaveLand();
});

it("skips the flight when its own place is pressed again, and turns round on Escape's way Home", async () => {
  const { launcher, screen, land } = await standOnStops();
  await launcher.goTo(land.files, { stop: "skins" });
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  expect(screen.travel.flownTo).toBe("skins");
  await launcher.goTo(land.files, { stop: "home" });
  expect(screen.travel.flownTo).toBe("home");
  await launcher.goTo(land.files, { stop: "home" });
  expect(screen.travel.flownTo).toBe("home");
  launcher.endTravel();
  expect([screen.travel.rests, land.stoodAt()]).toEqual([true, "home"]);
  launcher.leaveLand();
});

it("stands at the stop with no flight when motion is reduced", async () => {
  const { launcher, screen, land } = await standOnStops(true);
  await launcher.goTo(land.files, { stop: "skins" });
  expect([screen.travel.flownTo, land.stoodAt()]).toEqual([null, "skins"]);
  launcher.leaveLand();
});

const standOnUnraisedStops = async () => {
  settleOn("phone");
  const drawn: Scene[] = [];
  const screen = appScreen(drawn);
  const launcher = new Launcher(screen, "/emblem.png");
  const land = landWithStops();
  const finish = land.holdRaising();
  await launcher.prepareCovered([land.files], "home", () => {});
  await launcher.goTo(land.files, { stop: "home" });
  const seenBefore = land.raised.mock.calls.length;
  await vi.waitFor(() => expect(land.raised).toHaveBeenCalledWith("skins"));
  return { launcher, screen, land, finish, seenBefore, drawn };
};

it("shows Home before it raises any other stop, and raises them by itself once Home rests, on a phone too", async () => {
  const { launcher, land, finish, seenBefore } = await standOnUnraisedStops();
  expect([seenBefore, land.stoodAt()]).toEqual([0, "home"]);
  finish();
  launcher.leaveLand();
});

it("flies at once to a stop pressed too early, and lands on it once it is raised, raising it once", async () => {
  const { launcher, screen, land, finish, drawn } = await standOnUnraisedStops();
  const [waits, stands, lands] = [vi.fn(), vi.fn(), vi.fn()];
  const pressed = launcher.goTo(land.files, { stop: "skins", waits, stands, lands });
  expect([screen.travel.flownTo, screen.travel.look.mist]).toEqual(["skins", 0]);
  drawn.length = 0;
  await vi.waitFor(() => expect(drawn.length).toBeGreaterThan(1));
  await vi.waitFor(() => expect(screen.travel.rests).toBe(true), 3_000);
  expect([waits, stands, lands].map(({ mock }) => mock.calls.length)).toEqual([1, 1, 0]);
  finish();
  await pressed;
  await vi.waitFor(() => expect(lands).toHaveBeenCalledTimes(1));
  expect([land.stoodAt(), land.raised.mock.calls.length]).toEqual(["skins", 1]);
  launcher.leaveLand();
});

it("stays Home when Home is pressed again before the stop is raised", async () => {
  const { launcher, screen, land, finish } = await standOnUnraisedStops();
  const pressed = launcher.goTo(land.files, { stop: "skins" });
  await launcher.goTo(land.files, { stop: "home" });
  finish();
  expect(await pressed).toBeNull();
  await vi.waitFor(() => expect(screen.travel.rests).toBe(true), 3_000);
  expect([screen.travel.flownTo, land.stoodAt()]).toEqual([null, "home"]);
  launcher.leaveLand();
});

it("raises the stop a page was opened at before the first screen lifts", async () => {
  settleOn("phone");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const land = landWithStops();
  const shares: number[] = [];
  await launcher.prepareCovered([land.files], "skins", (share) => shares.push(share));
  expect(land.raised.mock.calls).toEqual([["skins"]]);
  expect([shares.toSorted((left, right) => left - right), shares.at(-1)]).toEqual([shares, 1]);
  await launcher.goTo(land.files, { stop: "skins" });
  expect([land.stoodAt(), land.raised.mock.calls.length]).toEqual(["skins", 1]);
  launcher.leaveLand();
});

it("tells a stop that did not load, and raises it at the next press", async () => {
  const told = vi.spyOn(console, "error").mockImplementation(() => {});
  const { launcher, screen, land } = await standOnStops();
  await vi.waitFor(() => expect(land.raised).toHaveBeenCalled());
  await vi.waitFor(() => expect(screen.travel.rests).toBe(true));
  launcher.leaveLand();
  const next = landWithStops();
  next.raised.mockImplementationOnce(() => {
    throw new Error("no answer");
  });
  await launcher.goTo(next.files);
  await vi.waitFor(() => expect(told).toHaveBeenCalledWith("launcher_stop_not_raised", expect.any(Error)));
  await launcher.goTo(next.files, { stop: "skins" });
  expect([next.raised.mock.calls.length, screen.travel.flownTo]).toEqual([2, "skins"]);
  launcher.leaveLand();
});

const everyFrameSeenBy = (screen: ReturnType<typeof appScreen>) => {
  const covered: number[] = [];
  const changed: number[] = [];
  screen.interface.showTravel = ({ mist, fade, leftBehind }) => {
    covered.push(Math.max(mist, fade));
    changed.push(leftBehind);
  };
  return { covered, changed };
};

const launcherOfPlaces = async (device: "phone" | "computer", motionIsReduced: boolean) => {
  settleOn(device);
  const showing = appScreen([]);
  Object.assign(showing, { travel: new Travel(() => motionIsReduced) });
  const launcher = new Launcher(showing, "/emblem.png");
  const land = thatStays(landWithStops().files);
  const games = Object.assign(
    placeOf(() => {}),
    {
      door: { stop: "spire", comesOut: { offset: { distance: 0.3, turn: 0, tilt: 0 }, seconds: 0.8 } },
    },
  );
  const places = {
    home: { files: land, stop: "home" },
    skins: { files: land, stop: "skins" },
    games: { files: games, stop: "games" },
    victory: { files: placeOf(() => {}), stop: "victory" },
  };
  const go = async (name: keyof typeof places) => {
    const { files, stop } = places[name];
    const lands = vi.fn();
    const reached = await launcher.goTo<Place>(files, { stop, lands });
    await vi.waitFor(() => expect(lands).toHaveBeenCalled(), 5_000);
    return reached;
  };
  await launcher.goTo(land, { stop: "home" });
  await vi.waitFor(() => expect(showing.travel.rests).toBe(true));
  return { launcher, showing, go };
};

const WAYS_BETWEEN = [
  "skins",
  "games",
  "skins",
  "victory",
  "games",
  "home",
  "victory",
  "home",
  "games",
  "victory",
  "skins",
  "home",
] as const;

it.each([
  { device: "computer", motionIsReduced: false },
  { device: "computer", motionIsReduced: true },
  { device: "phone", motionIsReduced: false },
  { device: "phone", motionIsReduced: true },
] as const)(
  "never covers the land between two places, on a $device, with less motion: $motionIsReduced",
  { timeout: 60_000 },
  async ({ device, motionIsReduced }) => {
    const { launcher, showing, go } = await launcherOfPlaces(device, motionIsReduced);
    const { covered } = everyFrameSeenBy(showing);
    for (const place of nonEmpty(WAYS_BETWEEN)) expect(await go(place)).not.toBeNull();
    expect(covered.length).toBeGreaterThan(WAYS_BETWEEN.length);
    expect(Math.max(...covered)).toBe(0);
    launcher.leaveLand();
  },
);

it("changes the picture softly, with a still camera, where less motion is asked for", async () => {
  const { launcher, showing, go } = await launcherOfPlaces("computer", true);
  const { changed } = everyFrameSeenBy(showing);
  const seenFrom = vi.spyOn(showing.travel, "poseFrom");
  for (const place of ["skins", "games", "home"] as const) {
    changed.length = 0;
    await go(place);
    expect(changed.some((share) => share > 0 && share < 1)).toBe(true);
  }
  expect(nonEmpty(seenFrom.mock.results).every(({ value }) => value.distance === REST.distance)).toBe(true);
  launcher.leaveLand();
});

it("flies to the Spire while the gates are built, and comes out at them", { timeout: 30_000 }, async () => {
  const { launcher, showing } = await launcherOfPlaces("phone", false);
  let arrive = () => {};
  const games = Object.assign(
    placeOf(() => {}),
    {
      door: { stop: "spire", comesOut: { offset: { distance: 0.3, turn: 0, tilt: 0 }, seconds: 0.8 } },
    },
  );
  games.load.mockImplementationOnce(() => new Promise<void>((done) => (arrive = done)));
  const pressed = launcher.goTo(games);
  expect([showing.travel.flownTo, showing.travel.look.mist]).toEqual(["spire", 0]);
  await vi.waitFor(() => expect(games.load).toHaveBeenCalled());
  arrive();
  expect((await pressed)?.scene).toBe(games.scene);
  launcher.leaveLand();
});

const throughAGate = (opening: { picturedAfter: number; throughAfter: number }) => {
  const gate = { entered: 0, frames: 0 };
  const files = placeOf(() => void (gate.frames += 1));
  const build = files.build;
  return {
    gate,
    files: {
      ...files,
      build: async () => ({
        ...(await build()),
        gate: {
          show: () => {},
          enter: () => void (gate.entered = gate.frames),
          isTurning: false,
          get isPictured() {
            return gate.frames >= opening.picturedAfter;
          },
          get isThrough() {
            return gate.entered > 0 && gate.frames - gate.entered >= opening.throughAfter;
          },
        },
      }),
    },
  };
};

it("walks through a gate once there is a picture in it, and leaves only when the picture fills the screen", async () => {
  settleOn("computer");
  const launcher = new Launcher(appScreen([]), "/emblem.png");
  const { gate, files } = throughAGate({ picturedAfter: 6, throughAfter: 5 });
  await launcher.goTo(files);
  await launcher.leavePlace();
  expect(gate.entered).toBeGreaterThanOrEqual(6);
  expect(gate.frames - gate.entered).toBeGreaterThanOrEqual(5);
  launcher.leaveLand();
});

it("closes the mist on a gate that never gets its picture, and never walks into it", async () => {
  settleOn("computer");
  const showing = appScreen([]);
  const launcher = new Launcher(showing, "/emblem.png");
  const { gate, files } = throughAGate({ picturedAfter: Infinity, throughAfter: 1 });
  await launcher.goTo(files);
  await launcher.leavePlace();
  expect([gate.entered, showing.travel.isCovered]).toEqual([0, true]);
  launcher.leaveLand();
});
