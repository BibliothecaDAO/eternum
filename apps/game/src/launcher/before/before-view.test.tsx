import { aspectName, catalogOrder, ordersOfAspect, sharedWords } from "@bibliothecadao/types";
import { IdentityRequestError } from "@realms-world/identity";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { buttonSaying, dialogIn, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";

import { ISLANDS_PATH, NEXT_SEASON_PATH } from "../places-route";
import { BeforeView } from "./before-view";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const served = { phases: [] as object[] };
const [first, second] = ordersOfAspect(2);

beforeEach(() => {
  served.phases = [{ phase: "frontier", startsAt: inDays(3), endsAt: inDays(53) }];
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
    if (pathname === "/api/factory/calendar") return Response.json({ phases: served.phases });
    if (pathname === "/api/directory")
      return Response.json({ shard: { url: "https://herald.test", chainId: "0x1", manifest: null, games: [] } });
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
  const { page } = await openLauncherPage({ [NEXT_SEASON_PATH]: <BeforeView /> }, { at: NEXT_SEASON_PATH, width });
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  const openAspect = async (aspect: string) => {
    await settled(() => expect(buttonSaying(page, aspect)?.disabled).toBe(false));
    await press(page, aspect);
  };
  return { page, says, openAspect, address: () => page.querySelector("[data-where]")?.textContent };
};

it.each([1440, 390, 360])("counts down to the season and leads to Invite friends, whole at %s wide", async (width) => {
  const { page, says, address } = await stand(width);
  await says(words.countdown.units.days);
  expect(page.querySelector('[role="timer"]')?.getAttribute("aria-label")).toMatch(/^Starts/);
  expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  await press(page, words.referrals.invite);
  expect(address()).toBe(REFERRALS_PATH);
});

it("keeps the Order chosen, and names it", async () => {
  const choose = vi.spyOn(identityClient, "chooseOrder").mockResolvedValue({ order: second!.orderId, members: {} });
  const { page, says, openAspect } = await stand();
  await openAspect(aspectName(2));
  expect(dialogIn(page)!.textContent).toContain(first!.fullOrderName);
  await press(dialogIn(page)!, second!.fullOrderName);
  await press(dialogIn(page)!, words.preseason.playAs(second!.orderName));
  await says(second!.fullOrderName);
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
  await says(first!.fullOrderName);
});

it("reads the kept Order again when the account had already chosen one", async () => {
  const kept = ordersOfAspect(3)[0]!.orderId;
  vi.spyOn(identityClient, "chooseOrder").mockRejectedValue(new IdentityRequestError(409, "aspect_chosen"));
  const { page, says, openAspect } = await stand();
  await openAspect(aspectName(2));
  await press(dialogIn(page)!, first!.fullOrderName);
  vi.mocked(identityClient.getOrderIntent).mockResolvedValue({ order: kept, members: {} });
  await press(dialogIn(page)!, words.preseason.playAs(first!.orderName));
  await says(catalogOrder(kept).fullOrderName);
  expect(dialogIn(page)).toBeNull();
});

it("leads back to the islands when no season is ahead", async () => {
  served.phases = [];
  const { page, address } = await stand();
  await settled(() => expect(address()).toBe(ISLANDS_PATH));
  expect(page.textContent).not.toContain(sharedWords.gameModeNames.eternum);
});
