// @vitest-environment jsdom
import { notifyManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { SharedDay } from "@/shell/share/day-card";
import { words as wordTable } from "@/ui/design-system/kit/words";
import { buttonSeen, seenText } from "@/testing/frontier/drawn-sheet";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { wordsDrawn } from "@/three/ui/drawn-words";
import { readsSettled, stateSettles } from "@/testing/settles";
import type { UiNode } from "@/three/ui/ui-node";

/** The signed-in Realms account as the app holds it, and identity answering as the Worker does for that account. */
const identity = vi.hoisted(() => {
  const state = { session: null as { user: { realmsId: string } } | null };
  const owner = () => state.session?.user.realmsId ?? "signed-out";
  return {
    state,
    client: {
      // Each account's own link for the day.
      createShare: vi.fn(async () => (owner() === "0xa" ? "AAAA2222" : "BBBB2222")),
      sharePosted: vi.fn(async () => {}),
      uploadShareCard: vi.fn(async (_code: string, _card: Blob) => {}),
      shareTally: vi.fn(async () => ({
        links: 0,
        posted: 0,
        visits: 0,
        joined: 0,
        activated: 0,
        friendsPaid: 0,
        fragmentsEarned: 0,
      })),
    },
  };
});
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () =>
    identity.state.session
      ? { status: "signed-in", session: identity.state.session, error: null, retry: vi.fn() }
      : { status: "anonymous", session: null, error: null, retry: vi.fn() },
  identityClient: identity.client,
}));
/** Each player's public name, as their card says it. */
const NAMES: Record<string, string> = { "0x1": "Ashwalker", "0x2": "Briar" };
/** The names reader, one object until a name changes, as the real one is. */
const NAMES_READER = vi.hoisted(() => ({}));
vi.mock("@/hooks/use-player-profile", () => ({
  usePlayerNames: () => NAMES_READER,
  usePlayerProfile: () => ({ name: null, portrait: null }),
  usePlayerDisplayName: (player: string) => NAMES[player],
  usePlayerName: (player: string) => ({ state: "named", text: NAMES[player], claimed: true }),
}));
/** The browser's images of a drawn card (jsdom has no canvas): each made afresh from what the card says. */
vi.mock("@/utils/card-image", async (original) => ({
  ...(await original<typeof import("@/utils/card-image")>()),
  cardJpeg: vi.fn(async (card: UiNode) => new Blob(wordsDrawn(card), { type: "image/jpeg" })),
  cardFile: vi.fn(async (card: UiNode, _size: unknown, name: string) => new File(wordsDrawn(card), name)),
}));

const { DayShareSheet } = await import("./day-share-sheet");
const { setViewportWidth } = await import("@/shell/frame/test-viewport");
const { cardFile, cardJpeg } = vi.mocked(await import("@/utils/card-image"));

const DAY = {
  day: 2,
  totals: { reveals: 35, cleared: 5, essence: 7_200, labor: 524 },
  rank: { from: 3, to: 1 },
  trail: ["Beasts", "Rift"] as const,
  best: { kind: "clear", site: "Beasts", guard: 483, paid: null } as const,
  realm: { name: "Temtinos", order: 5 },
};
const sharedDay = (player: string, gameId = 1) => ({ ...DAY, player, game: { chainId: "0x1", gameId } });

let host: HTMLDivElement;
let root: Root;
let client: QueryClient;
beforeEach(() => {
  standGameInterfaceInTestPage();
  notifyManager.setNotifyFunction((notify) => act(notify));
  for (const call of Object.values(identity.client)) call.mockClear();
  identity.state.session = null;
  // One app, one query client, for every sheet a test opens.
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  notifyManager.setNotifyFunction((notify) => notify());
});

type Asked = { mock: { calls: unknown[]; settledResults: unknown[] } };
const asked = (): Asked[] => [...Object.values(identity.client), cardJpeg, cardFile];
const callsMade = () => asked().reduce((sum, call) => sum + call.mock.calls.length, 0);
const unanswered = () =>
  callsMade() - asked().reduce((sum, call) => sum + call.mock.settledResults.filter(Boolean).length, 0);
const settle = async (held = 0, heldReads = 0) => {
  let made: number;
  do {
    made = callsMade();
    await stateSettles(() => expect(unanswered(), "calls not yet answered").toBe(held));
    await readsSettled(client, heldReads);
  } while (callsMade() !== made);
};
const signIn = (realmsId: string | null) => (identity.state.session = realmsId ? { user: { realmsId } } : null);
const openSheet = async (shared: SharedDay, held = 0, heldReads = 0) => {
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <DayShareSheet shared={shared} onClose={() => undefined} />
      </QueryClientProvider>,
    ),
  );
  await settle(held, heldReads);
};
const closeSheet = () =>
  act(async () => root.render(<QueryClientProvider client={client}>{null}</QueryClientProvider>));
const button = (word: string) =>
  buttonSeen(document.querySelector(`[aria-label="${wordTable.dayShare.share}"]`)!, word)!;
/** Presses Post on X and reads the link the post carries. */
const postOnX = async () => {
  const open = vi.spyOn(window, "open").mockImplementation(() => null);
  await act(async () => button("Post on X").click());
  const url = new URL(String(open.mock.calls[0]![0])).searchParams.get("url");
  open.mockRestore();
  return url;
};

it("posts the signed-in player's own link, never one an earlier player's sheet made on the same app", async () => {
  setViewportWidth(1440);
  signIn("0xa");
  await openSheet(sharedDay("0x1"));
  expect(await postOnX()).toBe(`${window.location.origin}/s/AAAA2222?via=x`);
  await closeSheet();

  // A signs out; B signs in on the same app and opens the same game's day 2.
  signIn(null);
  signIn("0xb");
  await openSheet(sharedDay("0x2"));
  expect(await postOnX()).toBe(`${window.location.origin}/s/BBBB2222?via=x`);
  expect(identity.client.sharePosted.mock.calls).toEqual([["AAAA2222"], ["BBBB2222"]]);
  // A's link is no longer held anywhere the app can read it.
  expect(client.getQueryCache().findAll({ queryKey: ["own-shares", "0xa"] })).toEqual([]);
});

it("asks identity for no link while nobody is signed in, and posts the game's address instead", async () => {
  setViewportWidth(1440);
  await openSheet(sharedDay("0x1"));
  expect(identity.client.createShare).not.toHaveBeenCalled();
  expect(await postOnX()).toBe(`${window.location.origin}/`);
  expect(identity.client.uploadShareCard).not.toHaveBeenCalled();
});

it("publishes nothing when the sheet is opened and closed without a post, and the card on the press of Post on X", async () => {
  setViewportWidth(1440);
  signIn("0xa");
  await openSheet(sharedDay("0x1"));
  await closeSheet();
  expect(identity.client.uploadShareCard).not.toHaveBeenCalled();
  expect(identity.client.sharePosted).not.toHaveBeenCalled();

  await openSheet(sharedDay("0x1"));
  await postOnX();
  await settle();
  expect(identity.client.uploadShareCard).toHaveBeenCalledTimes(1);
  const [code, card] = identity.client.uploadShareCard.mock.calls[0]! as unknown as [string, Blob];
  expect(code).toBe("AAAA2222");
  expect(await card.text()).toContain("Ashwalker");
  // A second press publishes the same card again for nobody: once per sheet.
  await postOnX();
  await settle();
  expect(identity.client.uploadShareCard).toHaveBeenCalledTimes(1);
});

it("hands a phone's share sheet each sheet's own card: another game's day, another player's, without reloading", async () => {
  const share = vi.fn(async (_data: ShareData) => {});
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { canShare: () => true, share }));
  setViewportWidth(390);
  const shareNow = async () => {
    await stateSettles(() => expect(button("Share")?.disabled).toBe(false));
    await act(async () => button("Share").click());
    return share.mock.lastCall![0];
  };

  signIn("0xa");
  await openSheet(sharedDay("0x1", 1));
  const first = await shareNow();
  await closeSheet();
  await openSheet(sharedDay("0x1", 2));
  const secondGame = await shareNow();
  expect(secondGame.files![0]).not.toBe(first.files![0]);
  await closeSheet();

  signIn("0xb");
  await openSheet(sharedDay("0x2", 1));
  const otherPlayer = await shareNow();
  expect(await otherPlayer.files![0]!.text()).toContain("Briar");
  expect(await otherPlayer.files![0]!.text()).not.toContain("Ashwalker");
  expect(otherPlayer.url).toBe(`${window.location.origin}/s/BBBB2222?via=system`);
});

/** A phone whose share sheet takes images; each share it was handed. */
const phoneSheet = () => {
  const share = vi.fn(async (_data: ShareData) => {});
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { canShare: () => true, share }));
  setViewportWidth(390);
  return share;
};

it("makes the phone's image only once Herald's closing rank has answered, and with it", async () => {
  const share = phoneSheet();
  signIn("0xa");
  await openSheet({ ...sharedDay("0x1"), rank: undefined });
  expect(button(wordTable.share.making)?.disabled).toBe(true);
  await openSheet(sharedDay("0x1"));
  await act(async () => button("Share").click());
  expect(await share.mock.lastCall![0].files![0]!.text()).toContain("#1 ▲2");
});

it("shares and publishes the card as it is drawn at the press, after it changed with the sheet open", async () => {
  const share = phoneSheet();
  signIn("0xa");
  await openSheet(sharedDay("0x1"));
  // The realm is renamed while the sheet stays open: the same sheet, a new card.
  await openSheet({ ...sharedDay("0x1"), realm: { name: "Ilmarin", order: 5 } });
  await act(async () => button("Share").click());
  await settle();
  const sent = await share.mock.lastCall![0].files![0]!.text();
  expect(sent).toContain("Ilmarin");
  expect(sent).not.toContain("Temtinos");
  const [, unfurl] = identity.client.uploadShareCard.mock.calls[0]! as unknown as [string, Blob];
  expect(await unfurl.text()).toContain("Ilmarin");
});

it("publishes the changed card on a later share after an earlier one was published", async () => {
  const share = phoneSheet();
  signIn("0xa");
  await openSheet(sharedDay("0x1"));
  await act(async () => button("Share").click());
  await settle();
  await openSheet({ ...sharedDay("0x1"), realm: { name: "Ilmarin", order: 5 } });
  await act(async () => button("Share").click());
  await settle();
  expect(await share.mock.lastCall![0].files![0]!.text()).toContain("Ilmarin");
  const unfurls = identity.client.uploadShareCard.mock.calls as unknown as [string, Blob][];
  expect(await Promise.all(unfurls.map(([, card]) => card.text().then((words) => words.includes("Ilmarin"))))).toEqual([
    false,
    true,
  ]);
});

it("keeps Post on X waiting while the rank loads, publishes nothing then, and the whole card on a later press", async () => {
  setViewportWidth(1440);
  signIn("0xa");
  await openSheet({ ...sharedDay("0x1"), rank: undefined });
  expect(button(wordTable.share.making)?.disabled).toBe(true);
  const waiting = [...document.querySelectorAll<HTMLButtonElement>("button[aria-busy='true']")];
  expect(waiting.map((each) => [each.disabled, seenText(each)])).toEqual([
    [true, wordTable.share.making],
    [true, wordTable.share.making],
  ]);
  const post = waiting.at(-1)!;
  await act(async () => post.click());
  await settle();
  expect(identity.client.uploadShareCard).not.toHaveBeenCalled();
  await openSheet(sharedDay("0x1"));
  await postOnX();
  await settle();
  const [, unfurl] = identity.client.uploadShareCard.mock.lastCall! as unknown as [string, Blob];
  expect(await unfurl.text()).toContain("#1 ▲2");
});

it("publishes one press after another, so an earlier slow upload never lands over the later card", async () => {
  phoneSheet();
  signIn("0xa");
  const uploaded: string[] = [];
  let finishFirst = () => {};
  identity.client.uploadShareCard
    .mockImplementationOnce(async (_code: string, card: Blob) => {
      await new Promise<void>((resolve) => (finishFirst = resolve));
      uploaded.push(await card.text());
    })
    .mockImplementationOnce(async (_code: string, card: Blob) => void uploaded.push(await card.text()));
  await openSheet(sharedDay("0x1"));
  await act(async () => button("Share").click());
  await settle(1);
  await openSheet({ ...sharedDay("0x1"), realm: { name: "Ilmarin", order: 5 } }, 1);
  await act(async () => button("Share").click());
  await settle(1);
  // The later card waits for the earlier upload, then lands last.
  expect(identity.client.uploadShareCard).toHaveBeenCalledTimes(1);
  await act(async () => finishFirst());
  await settle();
  expect(uploaded.map((words) => words.includes("Ilmarin"))).toEqual([false, true]);
});

it("publishes a card once however often it is shared, and again on the next press after an upload failed", async () => {
  phoneSheet();
  signIn("0xa");
  identity.client.uploadShareCard.mockRejectedValueOnce(new Error("offline"));
  await openSheet(sharedDay("0x1"));
  for (let press = 0; press < 3; press += 1) {
    await act(async () => button("Share").click());
    await settle();
  }
  // The first upload failed; the second press tried again; the third found it published.
  expect(identity.client.uploadShareCard).toHaveBeenCalledTimes(2);
});

it("keeps Share waiting for the player's own link, so an early press never sends the bare game address", async () => {
  const share = phoneSheet();
  signIn("0xa");
  let answerLink = (_code: "AAAA2222") => {};
  identity.client.createShare.mockImplementationOnce(
    () => new Promise<"AAAA2222">((resolve) => (answerLink = resolve)),
  );
  await openSheet(sharedDay("0x1"), 1, 1);
  expect(button(wordTable.share.making)?.disabled).toBe(true);
  expect(button(wordTable.share.save)?.disabled).toBe(false);
  await act(async () => answerLink("AAAA2222"));
  await settle();
  await act(async () => button("Share").click());
  expect(share.mock.lastCall![0].url).toBe(`${window.location.origin}/s/AAAA2222?via=system`);
});

it("makes a picture that failed again on the next press, and shares it then", async () => {
  const share = phoneSheet();
  signIn("0xa");
  cardFile.mockRejectedValueOnce(new Error("offline"));
  await openSheet(sharedDay("0x1"));
  const sheet = () => document.querySelector(`[aria-label="${wordTable.dayShare.share}"]`)!;
  expect(seenText(sheet())).toContain(wordTable.share.failed);
  expect(seenText(sheet())).not.toContain(wordTable.share.making);
  await act(async () => button(wordTable.share.save).click());
  await settle();
  expect(seenText(sheet())).not.toContain(wordTable.share.failed);
  await act(async () => button("Share").click());
  expect(await share.mock.lastCall![0].files![0]!.text()).toContain("Ashwalker");
});

it("publishes the link's card on the next press after making it failed", async () => {
  setViewportWidth(1440);
  signIn("0xa");
  cardJpeg.mockRejectedValueOnce(new Error("offline"));
  await openSheet(sharedDay("0x1"));
  await postOnX();
  await settle();
  const [code, unfurl] = identity.client.uploadShareCard.mock.lastCall! as unknown as [string, Blob];
  expect(code).toBe("AAAA2222");
  expect(await unfurl.text()).toContain("Ashwalker");
});
