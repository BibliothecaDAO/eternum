import { aspectName } from "@bibliothecadao/types";
import { IdentityRequestError, SHARED_MOMENT_WORDS } from "@realms-world/identity";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { useConnectStore } from "@/shell/sign-in/connect";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { LinkPlace } from "./link-place";

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const SEASON_AHEAD = { phase: "frontier", season: 2, startsAt: inDays(14), endsAt: inDays(64) };
const SEASON_RUNNING = { phase: "frontier", season: 2, startsAt: inDays(-3), endsAt: inDays(47) };
const HAVOC = { kind: "aspect", moment: 3, name: "Ysolde", order: null, members: 188 } as const;
const DAY = { kind: "frontier-day", moment: 12, name: "Ashwalker" } as const;
const served = { phases: [] as object[] };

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
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  vi.spyOn(identityClient, "openShare").mockResolvedValue(HAVOC);
  vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({ held: false });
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

const follow = async (address: string, width?: number) => {
  const { page } = await openLauncherPage({ "/s/:code": <LinkPlace /> }, { at: address, width, land: false });
  const says = (line: string) => settled(() => expect(page.textContent).toContain(line));
  return { page, says };
};

it.each([1440, 390, 360])("names who invites a visitor to which Aspect, with Play alone, at %s wide", async (width) => {
  const { page, says } = await follow("/s/ABCD2345", width);
  await says(words.sharedLink.invites("Ysolde"));
  await says(words.aspectStep.join(aspectName(3)));
  await says(words.aspectStep.members(188));
  await says(words.sharedLink.reward);
  expect(buttonSaying(page, words.desktopAppPlace.shop)).toBeUndefined();
  expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
  useConnectStore.setState({ request: null });
  await press(page, words.app.play);
  expect(useConnectStore.getState().request).not.toBeNull();
});

it("lets the friend of a player with no Aspect pick their own", async () => {
  vi.mocked(identityClient.openShare).mockResolvedValue({ ...HAVOC, moment: null, members: null });
  const { page, says } = await follow("/s/ABCD2345", 390);
  await says(words.sharedLink.pickAspect);
  expect(page.querySelector("h1")?.textContent).toBe(words.sharedLink.invites("Ysolde"));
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
  await says(words.sharedLink.invitedTo("Ysolde", aspectName(3)));
  await says(words.sharedLink.reward);
  await says(words.preseason.register);
  expect(buttonSaying(page, aspectName(3))?.getAttribute("aria-pressed")).toBe("true");
  expect(buttonSaying(page, aspectName(1))?.getAttribute("aria-pressed")).toBe("false");
  expect(page.querySelectorAll("[data-cut-words]")).toHaveLength(0);
});

it("tells identity the channel the link was posted from, and nothing for one no player's link carries", async () => {
  await (await follow("/s/ABCD2345?via=system")).says(words.sharedLink.invites("Ysolde"));
  expect(identityClient.openShare).toHaveBeenLastCalledWith("ABCD2345", "system");
  await leaveLauncherPages();
  await (await follow("/s/ABCD2346?via=fax")).says(words.sharedLink.invites("Ysolde"));
  expect(identityClient.openShare).toHaveBeenLastCalledWith("ABCD2346", null);
});

it("says a link is not valid over the usual home, and asks identity nothing for a malformed one", async () => {
  vi.mocked(identityClient.openShare).mockRejectedValue(new IdentityRequestError(404, "share_unknown"));
  const unknown = await follow("/s/ABCD2345", 390);
  await unknown.says(words.sharedLink.unknown);
  expect(buttonSaying(unknown.page, words.desktopAppPlace.shop)?.getAttribute("href")).toMatch(/^\/shop/);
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
  await press(page, words.tryAgain);
  await says(words.sharedLink.invites("Ysolde"));
});

it("hands the first link a browser opened to the account that signs in, once, and again only while identity cannot answer", async () => {
  await (await follow("/s/ABCD2345")).says(words.sharedLink.invites("Ysolde"));
  await leaveLauncherPages();
  await (await follow("/s/WXYZ2345")).says(words.sharedLink.invites("Ysolde"));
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
  await (await follow("/s/ABCD2345")).says(words.sharedLink.invites("Ysolde"));
  await leaveLauncherPages();
  vi.mocked(identityClient.redeemSealCode).mockRejectedValueOnce(new IdentityRequestError(409, "own_invite_code"));
  signIn();
  for (const code of ["/s/not-1", "/s/not-2"]) {
    await (await follow(code)).says(words.sharedLink.unknown);
    await leaveLauncherPages();
  }
  expect(vi.mocked(identityClient.redeemSealCode).mock.calls).toEqual([["ABCD2345"]]);
});

it("hands a link opened by an account already signed in to that account at once, its places still beside Play", async () => {
  signIn();
  const { page, says } = await follow("/s/ABCD2345");
  await says(words.sharedLink.invites("Ysolde"));
  await settled(() => expect(vi.mocked(identityClient.redeemSealCode).mock.calls).toEqual([["ABCD2345"]]));
  expect(buttonSaying(page, words.desktopAppPlace.shop)?.getAttribute("href")).toMatch(/^\/shop/);
});
