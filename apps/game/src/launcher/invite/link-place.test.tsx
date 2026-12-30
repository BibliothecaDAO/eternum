import { type AspectId, aspectName, ordersOfAspect } from "@bibliothecadao/types";
import { IdentityRequestError, SHARED_MOMENT_WORDS } from "@realms-world/identity";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { buildEntryHref } from "@/play/navigation/play-route";
import { LAB_SCREENS } from "@/shell/lab/app-lab-fixtures";
import { useConnectStore } from "@/shell/sign-in/connect";
import { ConnectFlow } from "@/shell/sign-in/connect-flow";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { HOME_PATH } from "../places-route";
import { LinkPlace } from "./link-place";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const SEASON_AHEAD = { phase: "frontier", season: 2, startsAt: inDays(14), endsAt: inDays(64) };
const SEASON_RUNNING = { phase: "frontier", season: 2, startsAt: inDays(-3), endsAt: inDays(47) };
const HAVOC = { kind: "aspect", moment: 3, name: "Ysolde", order: null, members: 188 } as const;
const DAY = { kind: "frontier-day", moment: 12, name: "Ashwalker" } as const;
const [RUNNING] = LAB_SCREENS["first-visit"].games;
const FRIEND_GIFTS = 2;
const INVITED = words.sharedLink.invitedTo("Ysolde", aspectName(3));
const served = { phases: [] as object[], games: [] as object[] };

const signIn = () =>
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00Z", userId: "0x2" },
      user: { id: "0x2", realmsId: "0x2", address: null, name: "player", email: "player@test" },
    },
  });

beforeEach(() => {
  localStorage.clear();
  served.phases = [SEASON_RUNNING];
  served.games = [RUNNING!];
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  useConnectStore.setState({ request: null });
  vi.spyOn(identityClient, "availableSignInProviders").mockResolvedValue([]);
  vi.spyOn(identityClient, "openShare").mockResolvedValue(HAVOC);
  vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({ held: false });
  vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
  vi.spyOn(identityClient, "getOrderIntent").mockResolvedValue({ order: null, members: {} });
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    if (pathname === "/api/factory/calendar") return Response.json({ phases: served.phases });
    if (pathname === "/api/directory")
      return Response.json({
        shard: { url: "https://herald.test", chainId: RUNNING!.chainId, manifest: null, games: served.games },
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

const follow = async (address: string, width?: number) => {
  const { page } = await openLauncherPage(
    {
      "/s/:code": (
        <>
          <LinkPlace />
          <ConnectFlow />
        </>
      ),
    },
    { at: address, width, land: false },
  );
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  return { page, says };
};

const entryWith = (aspect: AspectId) => buildEntryHref({ chainId: RUNNING!.chainId, gameId: RUNNING!.game_id }, aspect);

it.each([1440, 390, 360])(
  "stands a visitor before the friend's tower, with both gifts and Play, at %s wide",
  async (width) => {
    const { page, says } = await follow("/s/ABCD2345", width);
    await says(INVITED);
    await says(words.sharedLink.rewardWhen);
    expect(page.textContent!.split(words.sharedLink.gift)).toHaveLength(FRIEND_GIFTS + 1);
    expect(buttonSaying(page, aspectName(3))?.getAttribute("aria-pressed")).toBe("true");
    expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
    useConnectStore.setState({ request: null });
    await press(page, words.app.play);
    expect(useConnectStore.getState().request).toEqual({ next: entryWith(3) });
  },
);

it("carries another tower's Faction into Play, and keeps the friend's gift in sight", async () => {
  const { page, says } = await follow("/s/ABCD2345", 390);
  await says(INVITED);
  await press(page, aspectName(1));
  await says(words.aspectStep.join(aspectName(1)));
  await says(words.sharedLink.gift);
  useConnectStore.setState({ request: null });
  await press(page, words.app.play);
  expect(useConnectStore.getState().request).toEqual({ next: entryWith(1) });
});

it("lets a registered player press another tower in the season, and carries it into Play as their change", async () => {
  signIn();
  vi.mocked(identityClient.getOrderIntent).mockResolvedValue({ order: ordersOfAspect(1)[0]!.orderId, members: {} });
  const { page, says } = await follow("/s/ABCD2345", 390);
  const isPressed = (aspect: AspectId) => buttonSaying(page, aspectName(aspect))?.getAttribute("aria-pressed");
  await settled(() => expect(isPressed(1)).toBe("true"));
  await press(page, aspectName(2));
  expect(isPressed(2)).toBe("true");
  await says(words.aspectStep.join(aspectName(2)));
  expect(buttonSaying(page, words.app.play)?.getAttribute("href")).toBe(
    buildEntryHref({ chainId: RUNNING!.chainId, gameId: RUNNING!.game_id }, 2, true),
  );
});

it("lights the friend's tower for the next visitor once the last one has signed in for Play", async () => {
  const first = await follow("/s/ABCD2345", 390);
  await first.says(INVITED);
  await press(first.page, aspectName(1));
  await press(first.page, words.app.play);
  await act(async () => signIn());
  await settled(() => expect(first.page.querySelector("[data-where]")?.textContent).toBe(entryWith(1)));
  await leaveLauncherPages();

  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  const next = await follow("/s/ABCD2345", 390);
  await next.says(INVITED);
  expect(buttonSaying(next.page, aspectName(3))?.getAttribute("aria-pressed")).toBe("true");
});

it("lets the friend of a player with no Aspect pick their own, and opens Play once they did", async () => {
  vi.mocked(identityClient.openShare).mockResolvedValue({ ...HAVOC, moment: null, members: null });
  const { page, says } = await follow("/s/ABCD2345", 390);
  await says(words.sharedLink.invites("Ysolde"));
  await says(words.aspectStep.title);
  expect(buttonSaying(page, words.app.play)?.disabled).toBe(true);
  await press(page, aspectName(2));
  await settled(() => expect(buttonSaying(page, words.app.play)?.disabled).toBe(false));
});

it("shows the invitation over Home when no season is open", async () => {
  served.games = [];
  const { says } = await follow("/s/ABCD2345", 390);
  await says(words.sharedLink.invites("Ysolde"));
  await says(words.sharedLink.reward);
});

it("says who shared which day, and promises no reward for it", async () => {
  vi.mocked(identityClient.openShare).mockResolvedValue(DAY);
  const { page, says } = await follow("/s/ABCD2345", 390);
  await says(SHARED_MOMENT_WORDS.title("Ashwalker", { kind: "frontier-day", day: 12 }));
  expect(page.textContent).not.toContain(words.sharedLink.reward);
});

it.each([1440, 390, 360])("opens the gate before the season, the friend's Aspect lit, at %s wide", async (width) => {
  served.phases = [SEASON_AHEAD];
  const { page, says } = await follow("/s/ABCD2345", width);
  await says(INVITED);
  await says(words.sharedLink.gift);
  await says(words.preseason.register);
  expect(buttonSaying(page, aspectName(3))?.getAttribute("aria-pressed")).toBe("true");
  expect(buttonSaying(page, aspectName(1))?.getAttribute("aria-pressed")).toBe("false");
  expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
});

it("registers a friend for the lit tower once they have signed in, and leaves one already registered in their own", async () => {
  served.phases = [SEASON_AHEAD];
  const choose = vi
    .spyOn(identityClient, "chooseOrder")
    .mockImplementation(async (order) => ({ order, members: { [order]: 1 } }));
  const first = await follow("/s/ABCD2345", 390);
  await first.says(INVITED);
  await press(first.page, words.preseason.register);
  await act(async () => signIn());
  await first.says(words.preseason.registered);
  expect(buttonSaying(first.page, aspectName(3))?.getAttribute("aria-pressed")).toBe("true");
  expect(choose).toHaveBeenCalledOnce();
  await leaveLauncherPages();

  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  const again = await follow("/s/ABCD2345", 390);
  await again.says(INVITED);
  await press(again.page, words.preseason.register);
  vi.mocked(identityClient.getOrderIntent).mockResolvedValue({ order: ordersOfAspect(1)[0]!.orderId, members: {} });
  await act(async () => signIn());
  await again.says(words.preseason.registered);
  await settled(() => expect(buttonSaying(again.page, aspectName(1))?.getAttribute("aria-pressed")).toBe("true"));
  expect(choose).toHaveBeenCalledOnce();
});

it("tells identity the channel the link was posted from, and nothing for one no player's link carries", async () => {
  await (await follow("/s/ABCD2345?via=system")).says(INVITED);
  expect(identityClient.openShare).toHaveBeenLastCalledWith("ABCD2345", "system");
  await leaveLauncherPages();
  await (await follow("/s/ABCD2346?via=fax")).says(INVITED);
  expect(identityClient.openShare).toHaveBeenLastCalledWith("ABCD2346", null);
});

it("says a link is not valid over the usual home, and asks identity nothing for a malformed one", async () => {
  vi.mocked(identityClient.openShare).mockRejectedValue(new IdentityRequestError(404, "share_unknown"));
  const unknown = await follow("/s/ABCD2345", 390);
  await unknown.says(words.sharedLink.unknown);
  expect(buttonSaying(unknown.page, words.app.shop)?.disabled).toBe(true);
  expect(buttonSaying(unknown.page, words.app.signIn)?.disabled).toBe(false);
  await leaveLauncherPages();

  vi.mocked(identityClient.openShare).mockClear();
  await (await follow("/s/not-a-code", 390)).says(words.sharedLink.unknown);
  expect(identityClient.openShare).not.toHaveBeenCalled();
});

it("asks again for a link identity could not answer", async () => {
  vi.mocked(identityClient.openShare).mockRejectedValueOnce(new IdentityRequestError(503, "season_unavailable"));
  const { page, says } = await follow("/s/ABCD2345", 390);
  await says(words.tryAgain);
  expect(page.textContent).not.toContain(words.sharedLink.unknown);
  expect(identityClient.openShare).toHaveBeenCalledOnce();
  await press(page, words.tryAgain);
  await says(INVITED);
});

it("hands the first link a browser opened to the account that signs in, once, and again only while identity cannot answer", async () => {
  await (await follow("/s/ABCD2345")).says(INVITED);
  await leaveLauncherPages();
  await (await follow("/s/WXYZ2345")).says(INVITED);
  expect(identityClient.redeemSealCode).not.toHaveBeenCalled();
  await leaveLauncherPages();

  vi.mocked(identityClient.redeemSealCode).mockRejectedValueOnce(new IdentityRequestError(503, "season_unavailable"));
  signIn();
  for (const code of ["/s/not-1", "/s/not-2", "/s/not-3"]) {
    await (await follow(code)).says(words.sharedLink.unknown);
    await leaveLauncherPages();
  }
  expect(vi.mocked(identityClient.redeemSealCode).mock.calls).toEqual([["ABCD2345"], ["ABCD2345"]]);
});

it("drops a carried code identity refused, so the next account on the browser is not offered it", async () => {
  await (await follow("/s/ABCD2345")).says(INVITED);
  await leaveLauncherPages();
  vi.mocked(identityClient.redeemSealCode).mockRejectedValueOnce(new IdentityRequestError(409, "own_invite_code"));
  signIn();
  for (const code of ["/s/not-1", "/s/not-2"]) {
    await (await follow(code)).says(words.sharedLink.unknown);
    await leaveLauncherPages();
  }
  expect(vi.mocked(identityClient.redeemSealCode).mock.calls).toEqual([["ABCD2345"]]);
});

it("redeems an invitation for a signed-in player and offers a way home", async () => {
  signIn();
  const { page, says } = await follow("/s/ABCD2345");
  await says(INVITED);
  await settled(() => expect(vi.mocked(identityClient.redeemSealCode).mock.calls).toEqual([["ABCD2345"]]));
  expect(buttonSaying(page, words.launcherVictory.home)?.getAttribute("href")).toBe(HOME_PATH);
});
