import { type AspectId, aspectName, ordersOfAspect, sharedWords, testnetGameName } from "@bibliothecadao/types";
import { IdentityRequestError } from "@realms-world/identity";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { PREREGISTRATION, prizeText } from "@/shell/play/preregistration-prizes";
import { PREREGISTRATION_RULES_PATH } from "@/shell/play/preregistration-route";
import { LAB_SCREENS } from "@/shell/lab/app-lab-fixtures";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { buttonSaying, dialogIn, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { nonEmpty } from "@/testing/non-empty";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { ISLANDS_PATH, NEXT_SEASON_PATH } from "../places-route";
import { PlacePage } from "../place-page";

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
    { [NEXT_SEASON_PATH]: <PlacePage name="before" /> },
    { at: NEXT_SEASON_PATH, width, land: false },
  );
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  const tower = (aspect: AspectId) => page.querySelector(`[data-aspect-id="${aspect}"]`);
  const pressTower = async (aspect: AspectId) => {
    await settled(() => expect(tower(aspect)).not.toBeNull());
    await press(page, aspectName(aspect));
  };
  const join = async (aspect: AspectId, button: string = words.preseason.register) => {
    await pressTower(aspect);
    await settled(() => expect(buttonSaying(page, button)?.disabled).toBe(false));
    await press(page, button);
  };
  return { page, says, tower, pressTower, join, address: () => page.querySelector("[data-where]")?.textContent };
};

it.each([1440, 390, 360])(
  "counts down, and leads who pre-registered to Invite friends, whole at %s wide",
  async (width) => {
    vi.mocked(identityClient.getOrderIntent).mockResolvedValue({
      order: second!.orderId,
      members: { [first!.orderId]: 40, [second!.orderId]: 69 },
    });
    const { page, says, address } = await stand(width);
    const { days, hours, minutes, seconds } = words.countdown.units;
    const inOneLine = new RegExp(`^\\d{2}${days}\\d{2}${hours}\\d{2}${minutes}\\d{2}${seconds}$`);
    await settled(() => expect(page.querySelector('[role="timer"]')?.textContent).toMatch(inOneLine));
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
  const { tower, says } = await stand(390);
  await says(words.preseason.count(111));
  expect(tower(2)!.textContent).toBe(`${aspectName(2)}42`);
  expect(tower(3)!.textContent).toBe(`${aspectName(3)}69`);
});

it("keeps Pre-register off until a tower is pressed, and offers Invite friends only once registered", async () => {
  vi.spyOn(identityClient, "chooseOrder").mockImplementation(async (order) => ({ order, members: { [order]: 1 } }));
  const { page, says, tower, pressTower } = await stand(390);
  await says(words.preseason.line);
  await says(words.preseason.count(0));
  expect(buttonSaying(page, words.referrals.invite)).toBeUndefined();
  expect(buttonSaying(page, words.preseason.register)?.disabled).toBe(true);
  await pressTower(2);
  expect(tower(2)!.getAttribute("aria-pressed")).toBe("true");
  expect(tower(2)!.textContent).not.toContain(words.app.you);
  await says(words.aspectStep.join(aspectName(2)));
  expect(page.textContent).not.toContain(words.preseason.line);
  await press(page, words.preseason.register);
  expect(dialogIn(page)).toBeNull();
  await says(words.preseason.registered);
  await says(words.preseason.count(1));
  expect(tower(2)!.textContent).toContain(words.app.you);
  expect(buttonSaying(page, words.preseason.register)).toBeUndefined();
});

it.each([1440, 390, 360])(
  "changes the Faction of a registered player who presses another tower, at %s wide",
  async (width) => {
    const other = ordersOfAspect(4)[0]!;
    vi.mocked(identityClient.getOrderIntent).mockResolvedValue({ order: second!.orderId, members: {} });
    vi.spyOn(identityClient, "chooseOrder").mockResolvedValue({ order: other.orderId, members: {} });
    const { page, says, tower, join, pressTower } = await stand(width);
    await says(words.preseason.changeTower);
    await pressTower(4);
    await says(words.preseason.stayRegistered);
    expect(buttonSaying(page, words.preseason.changeFaction)!.textContent).toContain(aspectName(4));
    expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
    await pressTower(2);
    await says(words.referrals.invite);
    await join(4, words.preseason.changeFaction);
    await settled(() => expect(tower(4)!.textContent).toContain(words.app.you));
    await says(words.referrals.invite);
    expect(identityClient.chooseOrder).toHaveBeenCalledOnce();
  },
);

it.each([1440, 390, 360])("opens every prize level over the button that pre-registers, at %s wide", async (width) => {
  const { page, says, address } = await stand(width);
  await says(words.preseason.winRealmsNft);
  await press(page, words.preseason.winRealmsNft);
  for (const { players, prizes } of nonEmpty(PREREGISTRATION.levels)) {
    await says(words.preseason.opensAt(players));
    for (const prize of nonEmpty(prizes)) expect(page.textContent).toContain(prizeText(prize));
  }
  expect(page.textContent).toContain(words.preseason.ticket);
  expect(buttonSaying(page, words.preseason.register)).toBeDefined();
  expect(buttonSaying(page, words.sealCode.haveCode)).toBeDefined();
  expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  await press(page, words.preseason.winRealmsNft);
  expect(page.textContent).not.toContain(words.preseason.ticket);
  await press(page, words.preseason.rules);
  expect(address()).toBe(PREREGISTRATION_RULES_PATH);
});

it("leads to the Season page, where the past seasons are, from the bar", async () => {
  const { page, says } = await stand();
  await says(words.preseason.line);
  expect(buttonSaying(page, words.placeBar.season)?.getAttribute("href")).toBe("/season");
});

it("shows no prizes before another season", async () => {
  served.phases = [{ phase: "frontier", season: PREREGISTRATION.season + 1, startsAt: inDays(3), endsAt: inDays(53) }];
  const { page, says } = await stand();
  await says(words.seasonNamed(PREREGISTRATION.season + 1));
  expect(buttonSaying(page, words.preseason.winRealmsNft)).toBeUndefined();
});

it("gives a player an Order of the Faction they pressed, any of its four, and tells only the Faction", async () => {
  const given = new Set<number>();
  vi.spyOn(identityClient, "chooseOrder").mockImplementation(async (order) => {
    given.add(order);
    return { order, members: {} };
  });
  for (const share of [0, 0.3, 0.6, 0.99]) {
    vi.spyOn(Math, "random").mockReturnValue(share);
    const { page, says, join } = await stand();
    await join(2);
    await says(words.preseason.registered);
    for (const { fullOrderName } of nonEmpty(ordersOfAspect(2))) expect(page.textContent).not.toContain(fullOrderName);
    await leaveLauncherPages();
  }
  expect([...given].toSorted()).toEqual(
    ordersOfAspect(2)
      .map(({ orderId }) => orderId)
      .toSorted(),
  );
});

it("says a choice that was not kept did not go through, and keeps it on Try again", async () => {
  const choose = vi.spyOn(identityClient, "chooseOrder").mockRejectedValueOnce(new Error("offline"));
  choose.mockResolvedValue({ order: first!.orderId, members: {} });
  const { page, says, tower, join } = await stand();
  await join(2);
  await says(failureLine("season"));
  await press(page, words.tryAgain);
  await says(words.preseason.registered);
  expect(tower(2)!.textContent).toContain(words.app.you);
  expect(page.textContent).not.toContain(failureLine("season"));
});

it("shows the Faction the account had already chosen", async () => {
  const kept = ordersOfAspect(3)[0]!.orderId;
  vi.spyOn(identityClient, "chooseOrder").mockRejectedValue(new IdentityRequestError(409, "aspect_chosen"));
  const { says, tower, join } = await stand();
  await says(words.preseason.count(0));
  vi.mocked(identityClient.getOrderIntent).mockResolvedValue({ order: kept, members: {} });
  await join(2);
  await says(words.preseason.registered);
  expect(tower(3)!.textContent).toContain(words.app.you);
});

it("leads back to the islands when no season is ahead", async () => {
  served.phases = [];
  const { page, address } = await stand();
  await settled(() => expect(address()).toBe(ISLANDS_PATH));
  expect(page.textContent).not.toContain(sharedWords.gameModeNames.eternum);
});

it("shows Pre-register waiting while the kept Faction is read", async () => {
  let answer = (_: { order: null; members: Record<number, number> }) => {};
  vi.mocked(identityClient.getOrderIntent).mockReturnValue(new Promise((resolve) => void (answer = resolve)));
  const { page, says, pressTower } = await stand(390);
  await says(words.preseason.line);
  await pressTower(2);
  expect(buttonSaying(page, words.preseason.register)?.getAttribute("aria-busy")).toBe("true");
  await act(async () => answer({ order: null, members: {} }));
  await settled(() => expect(buttonSaying(page, words.preseason.register)?.disabled).toBe(false));
});
