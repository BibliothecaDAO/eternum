import { IdentityRequestError, type SealCode } from "@realms-world/identity";
import { act } from "react";
import { afterEach, beforeEach, expect, it, type MockInstance, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { settled } from "@/testing/launcher-page";
import { signInWithReads, TEST_CHAIN } from "@/testing/player-reads";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { CodeWindow } from "./code-window";

const { sealCode } = words;
const SEASON = { chainId: TEST_CHAIN, gameId: 7 };
const seasonGame = {
  game_id: 7,
  name: "frontier-1900000000",
  season_number: 3,
  clock_scale: 1,
  status: "Live",
  clock: { start_main_at: 1_900_000_000, end_at: 1_950_000_000 },
};

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let games: readonly object[];
let redeem: MockInstance<typeof identityClient.redeemSealCode>;

beforeEach(() => {
  games = [];
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  redeem = vi.spyOn(identityClient, "redeemSealCode");
});

afterEach(async () => {
  await page.close();
  useIdentitySessionStore.setState({ status: "loading", session: null });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const openWith = async (held: SealCode, address = "/shop") => {
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue(held);
  const owner = signInWithReads(() => games);
  page = await openWindowInTestPage(<CodeWindow owner={owner} onClose={() => {}} />, address);
  await settled(() => expect(page.field(sealCode.label)).toBeTruthy());
};

const typed = () => page.field(sealCode.label)!.value;

const send = async (code: string, answer: SealCode) => {
  redeem.mockResolvedValue(answer);
  await page.type(sealCode.label, code);
  await page.press(sealCode.redeem);
};

it("fills in the code a link brings, and sends it on Enter", async () => {
  redeem.mockResolvedValue({ held: true });
  await openWith({ held: false }, "/shop?code=CHAR-M234");
  expect(typed()).toBe("CHAR-M234");
  await act(async () =>
    page
      .field(sealCode.label)!
      .dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })),
  );
  expect(redeem.mock.calls).toEqual([["CHAR-M234"]]);
});

it("sends nothing while no code is typed", async () => {
  await openWith({ held: false });
  expect(page.button(sealCode.redeem)?.disabled).toBe(true);
});

it.each([
  ["seal", words.shop.sealYours],
  ["welcome-pack", words.shop.opened(words.shop.packs.Welcome)],
] as const)("shows what a redeemed %s gives, then the empty field again", async (granted, title) => {
  await openWith({ held: false });
  await send("WELC2345", { held: true, granted });
  await settled(() => expect(page.dialog()!.querySelectorAll("[data-reward]").length).toBeGreaterThan(0));
  expect([...document.querySelectorAll('[role="dialog"]')].map((one) => one.getAttribute("aria-label"))).toEqual([
    title,
  ]);
  await page.press(words.shop.collect);
  expect(page.title()).toBe(sealCode.haveCode);
  expect(typed()).toBe("");
  expect(page.text()).toContain(sealCode.heldLine);
});

it.each<[string, SealCode, string]>([
  ["none yet", { held: true }, sealCode.heldLine],
  ["this season", { held: true, season: SEASON }, sealCode.boundLine],
])("says which season a held Seal is for: %s", async (_, held, line) => {
  await openWith(held);
  expect(page.text()).toContain(line);
});

it("says whose invite a friend's code joined", async () => {
  await openWith({ held: false });
  await send("WXYZ2345", { held: false, invite: { name: "Emberhand" } });
  expect(redeem.mock.calls).toEqual([["WXYZ2345"]]);
  await settled(() => expect(page.text()).toContain(sealCode.joinedInvite("Emberhand")));
});

it("tells a Seal holder a second Seal code gives nothing, and keeps the code typed", async () => {
  await openWith({ held: true });
  redeem.mockRejectedValue(new IdentityRequestError(409, "seal_already_held"));
  await page.type(sealCode.label, "SEAL2345");
  await page.press(sealCode.redeem);
  await settled(() => expect(page.text()).toContain(words.shop.refused.seal_already_held));
  expect(typed()).toBe("SEAL2345");
});

it.each<[string, SealCode["redeemed"], string]>([
  ["a Seal not bound yet", { kind: "seal", queued: false }, sealCode.heldLine],
  ["a Welcome Pack on its way", { kind: "welcome-pack", queued: true }, sealCode.welcomePackGranted],
  ["a delivered Welcome Pack", { kind: "welcome-pack", queued: false }, sealCode.refused.welcome_pack_held],
  [
    "a Seal of an open season the directory lists not",
    { kind: "seal", queued: false, season: { ...SEASON, gameId: 8, open: true } },
    sealCode.boundLine,
  ],
  [
    "a Seal of an ended season",
    { kind: "seal", queued: false, season: { ...SEASON, open: false } },
    sealCode.refused.code_unavailable,
  ],
  [
    "a Seal of a listed season",
    { kind: "seal", queued: false, season: { ...SEASON, open: true } },
    sealCode.usedFor(words.seasonNamed(seasonGame.season_number)),
  ],
])("says what the player's own code already gave when it is typed again: %s", async (_, redeemed, line) => {
  games = [seasonGame];
  await openWith({ held: false });
  await send("MINE2345", { held: false, redeemed });
  await settled(() => expect(page.text()).toContain(line));
  expect(page.dialog()!.querySelector("[data-reward]")).toBeNull();
});

it("keeps the typed code when the service fails, and sends it again on Try again", async () => {
  await openWith({ held: false });
  redeem.mockRejectedValueOnce(new IdentityRequestError(503, "seal_codes_unavailable"));
  await page.type(sealCode.label, "WELC2345");
  await page.press(sealCode.redeem);
  await settled(() => expect(page.button(words.tryAgain)).toBeDefined());
  expect(typed()).toBe("WELC2345");
  redeem.mockResolvedValue({ held: true, granted: "welcome-pack" });
  await page.press(words.tryAgain);
  await settled(() => expect(page.dialog()!.querySelector("[data-reward]")).not.toBeNull());
  expect(redeem.mock.calls).toEqual([["WELC2345"], ["WELC2345"]]);
});
