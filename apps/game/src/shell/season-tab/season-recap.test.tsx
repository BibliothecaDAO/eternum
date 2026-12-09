import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** Prod's Playtest podium, as identity names it. */
const NAMES: Record<string, string> = {
  "0x4c21ba6f5c8e24182ee0eefd56de97ade5f7570041dd0ec7d7d8ece2195cc4": "Volcanic",
  "0x510fa645565fc77a784918630a27d0e1c07255b698fb44966ebd0b801439001": "djizus",
  "0x648174392d94df37bc7d59c3abf22116d20df16ddf0e380c5ff79aff86738c4": "Canzi",
};
const answerProfiles = (input: string | URL | Request) => {
  const url = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
  const accounts = url.searchParams.get("accounts")?.split(",") ?? [];
  if (!url.pathname.endsWith("/api/profiles")) return new Promise<Response>(() => {});
  return Promise.resolve(
    Response.json({
      profiles: Object.fromEntries(
        accounts.filter((account) => NAMES[account]).map((account) => [account, { name: NAMES[account] }]),
      ),
    }),
  );
};
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-out", session: null }),
}));
/**
 * The image library at its edge: the node it was handed and the size asked, answered with a PNG or a failure. Each PNG
 * holds the node's words as the image began, so a test reads whose deck a shared file shows.
 */
const snapshot = vi.hoisted(() => ({
  fails: false,
  calls: [] as { node: HTMLElement; width: number; height: number }[],
  /** What each image drew: the node's words as it was made. */
  words: [] as string[],
  /** While set, an image is still being made until it settles. */
  held: null as Promise<void> | null,
}));
vi.mock("modern-screenshot", () => ({
  domToBlob: async (node: HTMLElement, options: { width: number; height: number }) => {
    const words = node.textContent ?? "";
    snapshot.calls.push({ node, width: options.width, height: options.height });
    snapshot.words.push(words);
    await snapshot.held;
    if (snapshot.fails) throw new Error("canvas refused");
    return new Blob([words], { type: "image/png" });
  },
}));

/** The app the client runs in; the web unless a test says otherwise. */
const app = vi.hoisted(() => ({ channel: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  distributionChannel: () => app.channel,
}));

import type { HeraldFrontierLeaderboard } from "@bibliothecadao/eternum/game-sync";
import { seasonPodium } from "@/ui/features/frontier/board/season-pool";
import { SeasonOverRecap } from "@/shell/season-tab/season-over";
import { SeasonRaceRecap, SeasonRecap } from "@/shell/season-tab/season-recap";
import type { AspectSeasonGame } from "@/shell/herald";
import { SITE_KINDS } from "@/ui/features/frontier/board/season-detail";
import { TARGET_MARKS } from "@/ui/features/frontier/sites/site-marks";
import { setViewportWidth } from "../frame/test-viewport";
import { ARCHIVED_SEASONS, archivedSeason } from "./archive/archive";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { readPlayerName } from "@/services/identity/player-profiles";
import { stateSettles } from "@/testing/settles";
import { nonEmpty } from "@/testing/non-empty";

const SEASON_ONE = { chainId: ARCHIVED_SEASONS[0]!.chainId, gameId: ARCHIVED_SEASONS[0]!.game_id };
const BOARD = archivedSeason(SEASON_ONE)!.board;
const CANZI = "0x648174392d94df37bc7d59c3abf22116d20df16ddf0e380c5ff79aff86738c4";

let unmount: (() => Promise<void>) | null = null;
beforeEach(() => {
  vi.stubGlobal("fetch", answerProfiles);
});
afterEach(async () => {
  await unmount?.();
  snapshot.fails = false;
  snapshot.calls = [];
  snapshot.words = [];
  snapshot.held = null;
  app.channel = "web";
  vi.unstubAllGlobals();
});

const mountRecap = async ({
  width = 1440,
  viewer = CANZI,
  board = BOARD,
  onExit = vi.fn(),
  results = false,
}: {
  width?: number;
  viewer?: string | null;
  board?: HeraldFrontierLeaderboard;
  onExit?: () => void;
  /** The recap standing in a Results page, not covering the HUD. */
  results?: boolean;
} = {}) => {
  setViewportWidth(width);
  // What mounts the recap: the HUD, whose desktop draws under its own zoom, or a Results page.
  const host = Object.assign(document.createElement("div"), { id: "mount" });
  document.body.append(host);
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          {results ? (
            <SeasonRecap
              gameRef={SEASON_ONE}
              game={ARCHIVED_SEASONS[0]}
              board={board}
              viewer={viewer}
              ending="lifted"
              actions={null}
            />
          ) : (
            <SeasonOverRecap
              gameRef={SEASON_ONE}
              game={ARCHIVED_SEASONS[0]}
              board={board}
              viewer={viewer}
              ending="lifted"
              onExit={onExit}
            />
          )}
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  unmount = async () => {
    await act(async () => root.unmount());
    host.remove();
  };
  // Over the HUD the recap stands at the body's end, where the player meets it; on Results, in the page.
  return document.body;
};
const namesAnswered = (board: HeraldFrontierLeaderboard) =>
  stateSettles(() =>
    expect(nonEmpty(board.entries).filter(({ address }) => readPlayerName(address).state === "waiting")).toEqual([]),
  );
const open = async (options: Parameters<typeof mountRecap>[0] = {}) => {
  const host = await mountRecap(options);
  await namesAnswered(options.board ?? BOARD);
  return host;
};
const imageMade = (host: HTMLElement) => vi.waitFor(() => expect(host.querySelector("button[aria-busy]")).toBeNull());

/** The deck, the node Share makes into an image; and one of its cards. */
const deck = (host: HTMLElement) => host.querySelector<HTMLElement>(".season-deck");
const card = (host: HTMLElement, name: string) => host.querySelector<HTMLElement>(`[data-card="${name}"]`);
const text = (node: Element | null) => node?.textContent?.replace(/\s+/g, " ").trim();
/** The podium card's places, each as its cells: place, name, sites cleared and the prize it pays. */
const podium = (host: HTMLElement) =>
  [...host.querySelectorAll('[data-card="podium"] li')].map((place) =>
    [...place.querySelectorAll("b, .season-card__holder, .season-card__count")].map((cell) => cell.textContent),
  );
/** A card's tiles, each as its value and its name. */
const tiles = (node: Element) =>
  [...node.querySelectorAll(".season-card__tile")].map((tile) =>
    [...tile.querySelectorAll("b, small")].map((cell) => cell.textContent),
  );
/** The steps as a player reads them: each button's word (an icon's, its label), without its step number. */
const steps = (host: HTMLElement) =>
  [...host.querySelectorAll<HTMLButtonElement>("button[data-kind]")].map((button) => [
    button.getAttribute("aria-label") ?? wordOf(button),
    button.dataset.kind,
  ]);
const wordOf = (button: HTMLElement) =>
  [...button.querySelectorAll("span")].map((span) => span.lastChild?.textContent ?? "").join("") || button.textContent;
const hint = (host: HTMLElement) => host.querySelector(".season-recap__hint")?.textContent ?? null;
const press = (host: HTMLElement, word: string) =>
  act(async () =>
    [...host.querySelectorAll<HTMLButtonElement>("button")]
      .find((button) => (button.getAttribute("aria-label") ?? wordOf(button)) === word)!
      .click(),
  );
const pressLabelled = (host: HTMLElement, label: string) =>
  act(async () => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click());

it("tells the season and its ending, then the player's four cards: their place, the podium, their sites, their haul", async () => {
  const host = await open();
  expect([...host.querySelector("header")!.children].map((line) => line.textContent)).toEqual([
    "Playtest · Ended 31 Oct",
    wordTable.seasonEndings.lifted,
  ]);
  expect([...deck(host)!.querySelectorAll(".season-card__step")].map((step) => step.textContent)).toEqual([
    "1 · Your place",
    "2 · Podium",
    "3 · Your sites",
    "4 · Rewards",
  ]);
  const place = card(host, "place")!;
  expect(
    [".season-card__rank", ".season-card__of", ".season-card__name"].map((part) => text(place.querySelector(part))),
  ).toEqual(["#3", "of 45 realms", "Canzi"]);
  // No pool that season: no prize on the card.
  expect(place.querySelector(".season-card__prize")).toBeNull();
  expect(text(card(host, "podium")!.querySelector("h2"))).toBe("Volcanic won the season");
  // Camps, rifts, ruins and beasts, as Herald counts them; no Depth for a realm that never went through.
  const sites = card(host, "sites")!;
  expect(text(sites.querySelector(".season-card__big"))).toBe("114");
  expect(tiles(sites)).toEqual(
    SITE_KINDS.map((kind, index) => [["19", "32", "3", "60"][index], TARGET_MARKS[kind].word]),
  );
  expect(sites.querySelector(".season-card__depth")).toBeNull();
  expect(tiles(card(host, "haul")!)).toEqual([
    ["3", "Chests"],
    ["450", "LORDS"],
    ["173K", "Essence"],
    ["42.5K", "Labor"],
  ]);
  // The deck's foot: Frontier's lockup, the season, where to play.
  expect(
    [...deck(host)!.querySelectorAll(".season-deck__foot > span:not(.app-game-name)")].map((part) => part.textContent),
  ).toEqual(["Playtest", window.location.host]);
});

it("on a phone, steps through the four cards as a story: a mark each, a tap on to the next and back, a swipe too", async () => {
  const host = await open({ width: 390 });
  const frame = () => host.querySelector<HTMLElement>(".season-recap__frame")!;
  const marks = () => [...host.querySelectorAll(".season-recap__ticks li")].map((mark) => mark.hasAttribute("data-on"));
  expect([frame().dataset.card, marks()]).toEqual(["place", [true, false, false, false]]);
  await pressLabelled(host, "Next card");
  expect([frame().dataset.card, marks()]).toEqual(["podium", [true, true, false, false]]);
  await pressLabelled(host, wordTable.recap.previous);
  expect(frame().dataset.card).toBe("place");
  // A swipe left goes on; past the last card the story stays on it.
  const swipe = (from: number, to: number) =>
    act(async () => {
      frame().dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: from }));
      frame().dispatchEvent(new MouseEvent("pointerup", { bubbles: true, clientX: to }));
    });
  await swipe(300, 100);
  expect(frame().dataset.card).toBe("podium");
  await pressLabelled(host, "Next card");
  await pressLabelled(host, "Next card");
  await pressLabelled(host, "Next card");
  expect([frame().dataset.card, marks()]).toEqual(["haul", [true, true, true, true]]);
});

it("shows a desktop the whole deck, with no story to step", async () => {
  const host = await open({ width: 1440 });
  expect(host.querySelector(".season-recap__ticks")).toBeNull();
  expect(host.querySelector('button[aria-label="Next card"]')).toBeNull();
});

it("stands the podium in its card, the player's own place theirs, with Exit before the two steps to post", async () => {
  const onExit = vi.fn();
  pngClipboard();
  const host = await open({ onExit });
  expect(podium(host)).toEqual([
    ["1", "Volcanic", "166"],
    ["2", "djizus", "136"],
    ["3", "You", "114"],
  ]);
  expect(steps(host)).toEqual([
    ["Exit", "secondary"],
    ["Copy image", "secondary"],
    ["Post on X", "primary"],
  ]);
  await press(host, "Exit");
  expect(onExit.mock.calls.length).toBe(1);
});

it("shows a reader with no realm on the board a full four-card season overview, with nothing to share", async () => {
  const host = await open({ viewer: null });
  expect(deck(host)).toBeNull();
  expect(host.querySelector("[data-recap-overview]")).not.toBeNull();
  expect([...host.querySelectorAll<HTMLElement>(".season-card")].map((each) => each.dataset.card)).toEqual([
    "podium",
    "field",
    "sites",
    "haul",
  ]);
  expect(host.querySelector(".season-card__step")?.textContent).toBe("Podium");
  expect(podium(host)).toHaveLength(3);
  expect(steps(host).map(([word]) => word)).toEqual(["Exit"]);
  expect(hint(host)).toBeNull();
});

it("names the prize a place pays, on the place card and on the podium, once the season has a pool", async () => {
  const board = { ...BOARD, prize: { pool: "300000", top_n: 3, count: null, awards: [] } };
  const prizes = seasonPodium(board)!.map(({ lords }) => lords.toLocaleString("en-US"));
  const host = await open({ board });
  expect(text(card(host, "place")!.querySelector(".season-card__prize"))).toBe(`Prize · ${prizes[2]} LORDS`);
  expect(podium(host)).toEqual([
    ["1", "Volcanic", "166", prizes[0]],
    ["2", "djizus", "136", prizes[1]],
    ["3", "You", "114", prizes[2]],
  ]);
});

/**
 * A clipboard that takes PNGs, at its edge: each write keeps the image it was handed once that image is made, and a
 * write fails when its image does.
 */
const pngClipboard = () => {
  const copied: Blob[] = [];
  class PngClipboardItem {
    static supports = (type: string) => type === "image/png";
    constructor(readonly items: Record<string, Promise<Blob>>) {}
  }
  vi.stubGlobal("ClipboardItem", PngClipboardItem);
  vi.stubGlobal("navigator", {
    ...navigator,
    clipboard: {
      write: async (items: PngClipboardItem[]) => {
        for (const item of items) copied.push(await item.items["image/png"]!);
      },
    },
  });
  return copied;
};

/** X's compose page as the game opened it: its address's page, post and link, and where it opened. */
const xPosts = () => {
  const opened = vi.fn();
  vi.stubGlobal("open", opened);
  return () =>
    (opened.mock.calls as [string, string][]).map(([href, target]) => {
      const post = new URL(href);
      return [post.origin + post.pathname, post.searchParams.get("text"), post.searchParams.get("url"), target];
    });
};

const RESULTS = `${window.location.origin}/results/0x50524f44554354494f4e5f31386530376435323330633539393933-1`;

it("posts the season on X in two steps: Copy image puts the deck's image on the clipboard, Post on X opens the post", async () => {
  const copied = pngClipboard();
  const posts = xPosts();
  const host = await open({ width: 1440 });
  expect(hint(host)).toBe(wordTable.share.copyHint);
  await press(host, "Copy image");
  // The one image: the deck's own node at its wide size, the PNG the library made.
  expect(snapshot.calls).toEqual([{ node: deck(host), width: 1200, height: 675 }]);
  expect(copied.map((image) => image.type)).toEqual(["image/png"]);
  expect(steps(host).slice(-2)).toEqual([
    [wordTable.share.copied, "secondary"],
    ["Post on X", "primary"],
  ]);
  await press(host, "Post on X");
  expect(posts()).toEqual([["https://x.com/intent/tweet", "Playtest · #3 of 45 realms", RESULTS, "_blank"]]);
});

it("on a phone, keeps the steps in one row, Exit as its icon, and copies the tall deck", async () => {
  pngClipboard();
  const host = await open({ width: 390 });
  expect(steps(host)).toEqual([
    ["Exit", "secondary"],
    ["Copy image", "secondary"],
    ["Post on X", "primary"],
  ]);
  expect([...host.querySelectorAll('button[data-size="icon"]')].map((button) => button.textContent)).toEqual([""]);
  await press(host, "Copy image");
  expect(snapshot.calls).toEqual([{ node: deck(host), width: 1080, height: 1350 }]);
});

it("where the clipboard takes no PNG, saves the deck's image instead, and the hint says to add it to the post", async () => {
  vi.stubGlobal(
    "ClipboardItem",
    class {
      static supports = (type: string) => type === "text/plain";
    },
  );
  vi.stubGlobal("navigator", { ...navigator, clipboard: { write: async () => {} } });
  const saved: string[] = [];
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
    saved.push(this.download);
  });
  URL.createObjectURL = () => "blob:card";
  URL.revokeObjectURL = () => {};
  const host = await open({ width: 1440 });
  expect(hint(host)).toBe(wordTable.share.saveHint);
  await press(host, "Save image");
  expect(snapshot.calls.map(({ width, height }) => [width, height])).toEqual([[1200, 675]]);
  expect(saved).toEqual([wordTable.recap.fileName]);
  expect(steps(host).slice(-2)).toEqual([
    ["Image saved", "secondary"],
    ["Post on X", "primary"],
  ]);
  click.mockRestore();
});

it("says the image could not be made when the copy fails, and keeps Copy image to try again", async () => {
  pngClipboard();
  snapshot.fails = true;
  const host = await open({ width: 1440 });
  await press(host, "Copy image");
  expect(host.querySelector("[role=alert]")?.textContent).toBe(wordTable.share.failed);
  expect(steps(host).slice(-2)).toEqual([
    ["Copy image", "secondary"],
    ["Post on X", "primary"],
  ]);
});

/** A phone whose share sheet takes an image file, answering each share as `answer` does; each share it is handed. */
const shareSheet = (answer: () => Promise<void> = async () => {}) => {
  const shared: { files: File[]; text: string; url: string }[] = [];
  vi.stubGlobal("navigator", {
    ...navigator,
    canShare: ({ files }: { files?: File[] }) => (files?.length ?? 0) > 0,
    share: (data: { files: File[]; text: string; url: string }) => {
      shared.push(data);
      return answer();
    },
  });
  return shared;
};
const refusal = (name: string) => () => Promise.reject(Object.assign(new Error(name), { name }));

it("in the iOS app, shares the season in one press through iOS's sheet: the deck's image, its line and Results", async () => {
  app.channel = "app-store";
  const shared = shareSheet();
  const host = await open({ width: 390 });
  await imageMade(host);
  expect(steps(host)).toEqual([
    ["Exit", "secondary"],
    ["Share", "primary"],
  ]);
  expect(hint(host)).toBeNull();
  // Made before the press, as the sheet opens only within it, and once the podium's names are read.
  expect(snapshot.calls).toEqual([{ node: deck(host), width: 1080, height: 1350 }]);
  expect(snapshot.words[0]).toContain("Volcanic");
  expect(snapshot.words[0]).not.toContain("…");
  await press(host, "Share");
  expect(shared.map(({ files, text, url }) => [files.map((file) => [file.name, file.type]), text, url])).toEqual([
    [[[wordTable.recap.fileName, "image/png"]], "Playtest · #3 of 45 realms", RESULTS],
  ]);
  expect(host.querySelector("[role=alert]")).toBeNull();
});

it("in the iOS app, makes the deck's image only once identity has answered for every player it names", async () => {
  app.channel = "app-store";
  shareSheet();
  let answer = () => {};
  const answered = new Promise<void>((resolve) => (answer = resolve));
  const askIdentity = vi.fn(() => answered.then(() => Response.json({ profiles: {} })));
  vi.stubGlobal("fetch", askIdentity);
  // Players identity has not been asked for yet in this file: their names are still being read.
  const unasked = (address: string) => `0x7${address.slice(3)}`;
  const board = { ...BOARD, entries: BOARD.entries.map((entry) => ({ ...entry, address: unasked(entry.address) })) };
  await mountRecap({ width: 390, board, viewer: unasked(CANZI) });
  await vi.waitFor(() => expect(askIdentity).toHaveBeenCalled());
  expect(snapshot.calls).toEqual([]);
  await act(async () => answer());
  await vi.waitFor(() => expect(snapshot.calls).toHaveLength(1));
  expect(snapshot.words[0]).not.toContain("…");
});

it("in the iOS app, keeps Share when the player closes the sheet", async () => {
  app.channel = "app-store";
  shareSheet(refusal("AbortError"));
  const host = await open({ width: 390 });
  await imageMade(host);
  await press(host, "Share");
  expect(steps(host).at(-1)).toEqual(["Share", "primary"]);
  expect(host.querySelector("[role=alert]")).toBeNull();
});

it("in the iOS app, falls back to the two steps when the sheet does not open, and says so", async () => {
  app.channel = "app-store";
  pngClipboard();
  shareSheet(refusal("NotAllowedError"));
  const host = await open({ width: 390 });
  await imageMade(host);
  await press(host, "Share");
  expect(host.querySelector("[role=alert]")?.textContent).toBe(wordTable.share.shareFailed);
  expect(steps(host)).toEqual([
    ["Exit", "secondary"],
    ["Copy image", "secondary"],
    ["Post on X", "primary"],
  ]);
});

/**
 * The recap standing in a Results page on a phone, handed its season, its viewer and its board afresh by each `show`, as
 * its page hands them while the directory loads, accounts change and Herald answers.
 */
const resultsRecap = () => {
  setViewportWidth(390);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const query = new QueryClient();
  unmount = async () => {
    await act(async () => root.unmount());
    host.remove();
  };
  const show = async (game: (typeof ARCHIVED_SEASONS)[number] | null | undefined, viewer: string, board = BOARD) => {
    await act(async () =>
      root.render(
        <QueryClientProvider client={query}>
          <MemoryRouter>
            <SeasonRecap
              gameRef={SEASON_ONE}
              game={game}
              board={board}
              viewer={viewer}
              ending="lifted"
              actions={null}
            />
          </MemoryRouter>
        </QueryClientProvider>,
      ),
    );
    await namesAnswered(board);
  };
  return { host, show };
};
const VOLCANIC = BOARD.entries[0]!.address;

it("in the iOS app, makes no image before the season is known, then one with its title", async () => {
  app.channel = "app-store";
  const shared = shareSheet();
  const recap = resultsRecap();
  // The directory has not answered: the deck's foot reads "Frontier" for now, and Share waits.
  await recap.show(undefined, CANZI);
  expect(snapshot.calls).toEqual([]);
  expect(steps(recap.host).at(-1)).toEqual([wordTable.share.making, "primary"]);
  await recap.show(ARCHIVED_SEASONS[0], CANZI);
  expect(recap.host.textContent).toContain("Playtest");
  await imageMade(recap.host);
  expect(snapshot.calls).toHaveLength(1);
  await press(recap.host, "Share");
  expect(shared[0]!.text).toBe("Playtest · #3 of 45 realms");
  expect(await shared[0]!.files[0]!.text()).toContain("Playtest");
});

it("in the iOS app, shares a season no list holds under Frontier's name, once the lists have answered", async () => {
  app.channel = "app-store";
  const shared = shareSheet();
  const recap = resultsRecap();
  await recap.show(null, CANZI);
  await imageMade(recap.host);
  await press(recap.host, "Share");
  expect(shared[0]!.text).toBe("Frontier · #3 of 45 realms");
  expect(await shared[0]!.files[0]!.text()).toContain("Frontier");
});

it("in the iOS app, shares the new viewer's deck after the viewer changes, never the one before", async () => {
  app.channel = "app-store";
  const shared = shareSheet();
  const recap = resultsRecap();
  await recap.show(ARCHIVED_SEASONS[0], CANZI);
  await imageMade(recap.host);
  expect(snapshot.calls).toHaveLength(1);
  // Both players' names are already read: only the deck itself says the viewer changed.
  await recap.show(ARCHIVED_SEASONS[0], VOLCANIC);
  expect(text(card(recap.host, "place"))).toContain("Volcanic");
  await imageMade(recap.host);
  await press(recap.host, "Share");
  expect(shared[0]!.text).toBe("Playtest · #1 of 45 realms");
  const image = await shared[0]!.files[0]!.text();
  expect(image).toContain("#1");
  expect(image).not.toContain("#3");
});

it("in the iOS app, makes the image again when the board changes under the same viewer", async () => {
  app.channel = "app-store";
  const shared = shareSheet();
  const recap = resultsRecap();
  await recap.show(ARCHIVED_SEASONS[0], CANZI);
  await imageMade(recap.host);
  expect(snapshot.calls).toHaveLength(1);
  // Herald's board answers again with Canzi first: the same viewer, another place.
  const ranked = {
    ...BOARD,
    entries: BOARD.entries.map((entry) => ({ ...entry, rank: entry.address === CANZI ? 1 : entry.rank })),
  };
  await recap.show(ARCHIVED_SEASONS[0], CANZI, ranked);
  await imageMade(recap.host);
  await press(recap.host, "Share");
  expect(shared[0]!.text).toBe("Playtest · #1 of 45 realms");
  const image = await shared[0]!.files[0]!.text();
  expect(image).toContain("#1");
  expect(image).not.toContain("#3");
});

it("in the iOS app, throws away an image the deck changed under while it was made", async () => {
  app.channel = "app-store";
  const shared = shareSheet();
  let settle = () => {};
  snapshot.held = new Promise<void>((resolve) => (settle = resolve));
  const recap = resultsRecap();
  await recap.show(ARCHIVED_SEASONS[0], CANZI);
  await vi.waitFor(() => expect(snapshot.calls).toHaveLength(1));
  // Canzi's image is still being made when the viewer changes; it lands after Volcanic's is begun.
  await recap.show(ARCHIVED_SEASONS[0], VOLCANIC);
  await vi.waitFor(() => expect(snapshot.calls).toHaveLength(2));
  await act(async () => settle());
  await imageMade(recap.host);
  await press(recap.host, "Share");
  expect(shared).toHaveLength(1);
  expect(await shared[0]!.files[0]!.text()).toBe(snapshot.words[1]);
  expect(snapshot.words[1]).toContain("Volcanic");
});

it("in the iOS app, makes the image again of the deck drawn anew when the window widens past the phone's breakpoint", async () => {
  app.channel = "app-store";
  const shared = shareSheet();
  const recap = resultsRecap();
  await recap.show(ARCHIVED_SEASONS[0], CANZI);
  await imageMade(recap.host);
  const tall = deck(recap.host);
  expect(snapshot.calls).toEqual([{ node: tall, width: 1080, height: 1350 }]);
  // A wider window draws the deck's wide cut, a new node: its image is made of it, at its size.
  await act(async () => setViewportWidth(1440));
  await vi.waitFor(() => expect(snapshot.calls.at(-1)!.node).toBe(deck(recap.host)));
  expect(deck(recap.host)).not.toBe(tall);
  expect(snapshot.calls.at(-1)).toEqual({ node: deck(recap.host), width: 1200, height: 675 });
  await press(recap.host, "Share");
  expect(shared).toHaveLength(1);
  expect(await shared[0]!.files[0]!.text()).toBe(snapshot.words.at(-1));
});

it.each(["web", "play"] as const)(
  "on the %s channel, keeps the two steps even where the phone's sheet takes images, and makes no image unasked",
  async (channel) => {
    app.channel = channel;
    pngClipboard();
    const shared = shareSheet();
    const host = await open({ width: 390 });
    expect(steps(host)).toEqual([
      ["Exit", "secondary"],
      ["Copy image", "secondary"],
      ["Post on X", "primary"],
    ]);
    expect(hint(host)).toBe(wordTable.share.copyHint);
    expect(snapshot.calls).toEqual([]);
    expect(shared).toEqual([]);
  },
);

/**
 * jsdom has no ResizeObserver: each one records the node it watches, and a room's width is delivered, as a browser
 * does, only to the watched nodes still on the page.
 */
const watched = new Map<Element, ResizeObserverCallback>();
class RoomObserver {
  constructor(private readonly told: ResizeObserverCallback) {}
  observe(node: Element) {
    watched.set(node, this.told);
  }
  unobserve(node: Element) {
    watched.delete(node);
  }
  disconnect() {
    for (const [node, told] of watched) if (told === this.told) watched.delete(node);
  }
}
const roomIs = (width: number, height = 900) =>
  act(async () => {
    for (const [node, told] of watched)
      if (node.isConnected) told([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver);
  });

it("fits the deck to its room as the window widens past the phone's breakpoint and narrows back, measuring each room", async () => {
  watched.clear();
  vi.stubGlobal("ResizeObserver", RoomObserver);
  const host = await open({ width: 390 });
  const fit = () => host.querySelector<HTMLElement>(".season-recap__scaler")!.style.transform;
  // A phone: the story's frame is 358 px, one tall card (485 px) at a time, the first at the deck's margin.
  await roomIs(358);
  expect(fit()).toBe(`scale(${358 / 485}) translate(-40px, -40px)`);
  // Widened to a desktop: the whole wide deck (1200 px) fills the 1,360 px room, not the phone's old measure.
  await act(async () => setViewportWidth(1440));
  await roomIs(1360);
  expect(fit()).toBe(`scale(${1360 / 1200})`);
  // And back.
  await act(async () => setViewportWidth(390));
  await roomIs(358);
  expect(fit()).toBe(`scale(${358 / 485}) translate(-40px, -40px)`);
});

it("over the HUD, fits the four cards to the height the season and the steps leave, never below their words' least size", async () => {
  watched.clear();
  vi.stubGlobal("ResizeObserver", RoomObserver);
  const host = await open({ width: 1280 });
  const fit = () => host.querySelector<HTMLElement>(".season-recap__scaler")!.style.transform;
  const shared = () => host.querySelector<HTMLElement>(".season-recap__layout")!.style.getPropertyValue("--deck-width");
  // A 1280 × 720 laptop leaves the cards 1,200 px across and 506 px down: they stand 900 px wide (506 × 16 / 9), and
  // the season above and the steps under them take that width too.
  await roomIs(1200, 506.25);
  expect(fit()).toBe(`scale(${900 / 1200})`);
  expect(shared()).toBe("900px");
  // A room too short for the deck's smallest words (19 px) to read at 14 px keeps it at that size: the recap scrolls.
  await roomIs(1200, 300);
  expect(fit()).toBe(`scale(${14 / 19})`);
  // A tall room fills its width.
  await roomIs(1200, 900);
  expect(fit()).toBe("scale(1)");
});

it("covers the HUD from the body's end, clear of the zoom the desktop HUD draws under, and stands in a Results page", async () => {
  const mountOf = (host: HTMLElement) => host.querySelector(".season-recap")!.closest("#mount");
  expect(mountOf(await open())).toBeNull();
  await unmount!();
  expect(mountOf(await open({ results: true }))).not.toBeNull();
});

it("in the story, a mouse drag across Next steps once, a drag back across it once back, and a tap or a key one", async () => {
  const host = await open({ width: 390 });
  const next = host.querySelector<HTMLButtonElement>('button[aria-label="Next card"]')!;
  const shown = () => host.querySelector<HTMLElement>(".season-recap__frame")!.dataset.card;
  // A mouse press as the browser reports it over the overlaid control: down, up, then the click it ends in (a pointer's
  // click counts one, `detail` 1).
  const press = (from: number, to: number) =>
    act(async () => {
      next.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: from }));
      next.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, clientX: to }));
      next.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: to, detail: 1 }));
    });
  await press(320, 220);
  expect(shown()).toBe("podium");
  await press(220, 320);
  expect(shown()).toBe("place");
  // A tap barely moves: Next steps on.
  await press(300, 302);
  expect(shown()).toBe("podium");
  // A key presses Next with no pointer at all.
  await act(async () => next.click());
  expect(shown()).toBe("sites");
});

it("in the story, a key presses Next after a touch swipe, which ends in no click, and steps once", async () => {
  const host = await open({ width: 390 });
  const next = host.querySelector<HTMLButtonElement>('button[aria-label="Next card"]')!;
  const shown = () => host.querySelector<HTMLElement>(".season-recap__frame")!.dataset.card;
  // A touch swipe left over Next: down and up, and no click after it.
  await act(async () => {
    next.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, clientX: 320 }));
    next.dispatchEvent(new MouseEvent("pointerup", { bubbles: true, clientX: 220 }));
  });
  expect(shown()).toBe("podium");
  // Then Enter on Next: a click no pointer made.
  await act(async () => next.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 })));
  expect(shown()).toBe("sites");
});

const RACE_SEASON = {
  chainId: "0x1",
  game_id: 3,
  name: "frontier-0",
  mode: "frontier",
  status: "Ended",
  clock_scale: 1,
  clock: { start_main_at: 100, end_at: 200 },
  player_count: 1240,
  player_state: null,
  aspect_race: {
    finish_height: 10_000,
    season_days: 50,
    heights: { 1: 10_000, 2: 6_000, 3: 3_000, 4: 1_000 },
    triumph_percents: { 1: 150, 2: 200, 3: 50, 4: 200 },
  },
} as unknown as AspectSeasonGame;

const fieldRows = async (game: AspectSeasonGame) => {
  setViewportWidth(1440);
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SeasonRaceRecap game={game} ending="lifted" actions={null} />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  unmount = async () => {
    await act(async () => root.unmount());
    host.remove();
  };
  return [...host.querySelectorAll('[data-card="sites"] .season-chronicle__row')].map((row) =>
    [...row.children].map((cell) => cell.textContent),
  );
};

it("counts each Aspect's members on the race recap's field card, and draws no count Herald did not send", async () => {
  const counted = await fieldRows({ ...RACE_SEASON, aspect_members: { 1: 389, 2: 412, 3: 314, 4: 298 } });
  expect(counted.map((row) => row[1])).toEqual(
    [389, 412, 314, 298].map((count) => wordTable.aspectStep.members(count)),
  );
  await unmount?.();
  const uncounted = await fieldRows(RACE_SEASON);
  expect(uncounted.map((row) => row.length)).toEqual([1, 1, 1, 1]);
});
