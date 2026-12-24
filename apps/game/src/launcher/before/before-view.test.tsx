import { aspectName, catalogOrder, orders, ordersOfAspect, sharedWords, testnetGameName } from "@bibliothecadao/types";
import { IdentityRequestError } from "@realms-world/identity";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { PREREGISTRATION, prizeText } from "@/shell/play/preregistration-prizes";
import { PREREGISTRATION_RULES } from "@/shell/play/preregistration-rules";
import { LAB_SCREENS } from "@/shell/lab/app-lab-fixtures";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { buttonSaying, dialogIn, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { nonEmpty } from "@/testing/non-empty";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { ISLANDS_PATH, NEXT_SEASON_PATH } from "../places-route";
import { BeforeView } from "./before-view";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const served = { phases: [] as object[], games: [] as object[], answer: null as Promise<Response> | null, members: {} };
const [first, second] = ordersOfAspect(2);

beforeEach(() => {
  served.answer = null;
  served.games = [];
  served.phases = [{ phase: "frontier", season: PREREGISTRATION.season, startsAt: inDays(3), endsAt: inDays(53) }];
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: "0x2" },
      user: { id: "0x2", realmsId: "0x2", address: null, name: "player", email: "player@test" },
    },
  });
  vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
  vi.spyOn(identityClient, "getOrderIntent").mockResolvedValue({ order: null, members: {} });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    if (pathname === "/api/factory/calendar") return served.answer ?? Response.json({ phases: served.phases });
    if (pathname === "/api/order-intent") return Response.json({ order: null, members: served.members });
    if (pathname === "/api/directory")
      return Response.json({
        shard: { url: "https://herald.test", chainId: "0x1", manifest: null, games: served.games },
      });
    return Response.json({ games: [], next: null, failures: [], profiles: {} });
  });
});

afterEach(async () => {
  await leaveLauncherPages();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

const stand = async (width?: number) => {
  const { page } = await openLauncherPage(
    { [NEXT_SEASON_PATH]: <BeforeView /> },
    { at: NEXT_SEASON_PATH, width, land: false },
  );
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  const openAspect = async (aspect: string) => {
    await settled(() => expect(buttonSaying(page, aspect)?.disabled).toBe(false));
    await press(page, aspect);
  };
  return { page, says, openAspect, address: () => page.querySelector("[data-where]")?.textContent };
};

it.each([1440, 390, 360])(
  "counts down, and leads who pre-registered to Invite friends, whole at %s wide",
  async (width) => {
    vi.mocked(identityClient.getOrderIntent).mockResolvedValue({
      order: second!.orderId,
      members: { [first!.orderId]: 40, [second!.orderId]: 69 },
    });
    const { page, says, address } = await stand(width);
    await says(words.countdown.units.days);
    await says(words.preseason.count(109));
    await says(words.preseason.registered);
    await says(words.preseason.friendTicket);
    expect(page.querySelector('[role="timer"]')?.getAttribute("aria-label")).toMatch(/^Starts/);
    expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
    await press(page, words.referrals.invite);
    expect(address()).toBe(REFERRALS_PATH);
  },
);

it.each([390, 360])(
  "keeps every way on whole at %s wide while a testnet game runs before the season",
  async (width) => {
    const [running] = LAB_SCREENS["season-running"].games;
    served.games = [{ ...running, name: testnetGameName(running!.clock.start_main_at) }];
    const { page, says } = await stand(width);
    await says(words.play.finalTestnet);
    await says(words.preseason.winRealmsNft);
    expect(buttonSaying(page, words.sealCode.haveCode)).toBeDefined();
    expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  },
);

it("shows a signed-out visitor how many players pre-registered, and each Aspect's own number", async () => {
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  vi.mocked(identityClient.getOrderIntent).mockRestore();
  served.members = { [first!.orderId]: 40, [second!.orderId]: 2, [ordersOfAspect(3)[0]!.orderId]: 69 };
  const { page, says } = await stand(390);
  await says(words.preseason.count(111));
  expect(page.textContent).toMatch(new RegExp(`${aspectName(2)}\\D*42`));
  expect(page.textContent).toMatch(new RegExp(`${aspectName(3)}\\D*69`));
});

it("opens the Orders on Pre-register, and offers Invite friends only once registered", async () => {
  vi.spyOn(identityClient, "chooseOrder").mockImplementation(async (order) => ({ order, members: { [order]: 1 } }));
  const { page, says } = await stand(390);
  await says(words.preseason.line);
  await says(words.preseason.count(0));
  expect(buttonSaying(page, words.referrals.invite)).toBeUndefined();
  await press(page, words.preseason.register);
  const picked = [...dialogIn(page)!.querySelectorAll("button")]
    .map((button) => orders.find(({ fullOrderName }) => button.textContent?.includes(fullOrderName)))
    .find((order) => order !== undefined)!;
  await press(dialogIn(page)!, picked.fullOrderName);
  await press(dialogIn(page)!, words.preseason.playAs(picked.orderName));
  await says(words.preseason.registered);
  await says(words.preseason.count(1));
  expect(buttonSaying(page, words.preseason.register)).toBeUndefined();
});

it("opens every prize level from the Realms NFT, then the rules, which close back on the prizes", async () => {
  const { page, says } = await stand(360);
  await says(words.preseason.winRealmsNft);
  await press(page, words.preseason.winRealmsNft);
  const listed = dialogIn(page)!.textContent;
  for (const { players, prizes } of nonEmpty(PREREGISTRATION.levels)) {
    expect(listed).toContain(words.preseason.level(players));
    for (const prize of nonEmpty(prizes)) expect(listed).toContain(prizeText(prize));
  }
  expect(listed).toContain(words.preseason.opensAt(1_000));
  expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  await press(dialogIn(page)!, words.preseason.rules);
  for (const { title } of nonEmpty(PREREGISTRATION_RULES)) expect(dialogIn(page)!.textContent).toContain(title);
  await press(dialogIn(page)!, words.close);
  expect(dialogIn(page)!.textContent).toContain(words.preseason.ticket);
  await press(dialogIn(page)!, words.close);
  expect(dialogIn(page)).toBeNull();
});

it("shows no prizes before another season", async () => {
  served.phases = [{ phase: "frontier", season: PREREGISTRATION.season + 1, startsAt: inDays(3), endsAt: inDays(53) }];
  const { page, says } = await stand();
  await says(words.seasonNamed(PREREGISTRATION.season + 1).toUpperCase());
  expect(buttonSaying(page, words.preseason.winRealmsNft)).toBeUndefined();
});

it("keeps the Order chosen, and names it", async () => {
  const choose = vi.spyOn(identityClient, "chooseOrder").mockResolvedValue({ order: second!.orderId, members: {} });
  const { page, openAspect } = await stand();
  await openAspect(aspectName(2));
  expect(dialogIn(page)!.textContent).toContain(first!.fullOrderName);
  expect(dialogIn(page)!.textContent).not.toContain(words.aspectStep.orderBinds);
  await press(dialogIn(page)!, second!.fullOrderName);
  await press(dialogIn(page)!, words.preseason.playAs(second!.orderName));
  await settled(() => expect(buttonSaying(page, second!.fullOrderName)).toBeDefined());
  expect(choose.mock.calls).toEqual([[second!.orderId]]);
  expect(dialogIn(page)).toBeNull();
});

it("says a choice that was not kept did not go through, and keeps it on Try again", async () => {
  const choose = vi.spyOn(identityClient, "chooseOrder").mockRejectedValueOnce(new Error("offline"));
  choose.mockResolvedValue({ order: first!.orderId, members: {} });
  const { page, says, openAspect } = await stand();
  await openAspect(aspectName(2));
  await press(dialogIn(page)!, first!.fullOrderName);
  await press(dialogIn(page)!, words.preseason.playAs(first!.orderName));
  await says(failureLine("season"));
  await press(dialogIn(page)!, words.tryAgain);
  await settled(() => expect(dialogIn(page)).toBeNull());
  await settled(() => expect(buttonSaying(page, first!.fullOrderName)).toBeDefined());
});

it("reads the kept Order again when the account had already chosen one", async () => {
  const kept = ordersOfAspect(3)[0]!.orderId;
  vi.spyOn(identityClient, "chooseOrder").mockRejectedValue(new IdentityRequestError(409, "aspect_chosen"));
  const { page, openAspect } = await stand();
  await openAspect(aspectName(2));
  await press(dialogIn(page)!, first!.fullOrderName);
  vi.mocked(identityClient.getOrderIntent).mockResolvedValue({ order: kept, members: {} });
  await press(dialogIn(page)!, words.preseason.playAs(first!.orderName));
  await settled(() => expect(buttonSaying(page, catalogOrder(kept).fullOrderName)).toBeDefined());
  expect(dialogIn(page)).toBeNull();
});

it("leads back to the islands when no season is ahead", async () => {
  served.phases = [];
  const { page, address } = await stand();
  await settled(() => expect(address()).toBe(ISLANDS_PATH));
  expect(page.textContent).not.toContain(sharedWords.gameModeNames.eternum);
});

it("lets a player leave while the season is still being read", async () => {
  served.answer = new Promise<Response>(() => {});
  const { page, says, address } = await stand();
  await says(words.chat.loading);
  await press(page, words.back);
  expect(address()).toBe(ISLANDS_PATH);
});

it("shows Pre-register waiting while the Orders are read", async () => {
  let answer = (_: { order: null; members: Record<number, number> }) => {};
  vi.mocked(identityClient.getOrderIntent).mockReturnValue(new Promise((resolve) => void (answer = resolve)));
  const { page, says } = await stand(390);
  await says(words.preseason.line);
  expect(buttonSaying(page, words.preseason.register)?.getAttribute("aria-busy")).toBe("true");
  await act(async () => answer({ order: null, members: {} }));
  await settled(() => expect(buttonSaying(page, words.preseason.register)?.disabled).toBe(false));
  await press(page, words.preseason.register);
  expect(dialogIn(page)?.textContent).toContain(words.preseason.orderTitle);
});
