import { afterEach, expect, it, vi } from "vitest";

import { DeviceRemovedError } from "@bibliothecadao/eternum";

import { DEVICE_LIMIT_REACHED, markGameplayAccountUnavailable } from "@/hooks/context/gameplay-account-sync";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { useConnectStore } from "@/shell/sign-in/connect";
import { buttonSaying, dialogIn, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { clockLine } from "@/ui/design-system/kit/clock-chip";
import { words } from "@/ui/design-system/kit/words";
import { doorwayView, type GameRefusal } from "@/ui/features/game-entry/doorway/doorway-view";

import { ISLANDS_PATH } from "../places-route";
import { GateHold } from "./gate-hold";

const GATE = "/g/0xa/5/map";
const RESULTS = "/results/0xa-5";
const retry = vi.fn();
const openRealm = vi.fn();

const stand = async (view: ReturnType<typeof doorwayView>, opensAt: number | null = null, width?: number) => {
  const { page } = await openLauncherPage(
    {
      [GATE]: (
        <GateHold
          view={view}
          opensAt={opensAt}
          retry={retry}
          openRealm={openRealm}
          signIn={() => {}}
          results={RESULTS}
        />
      ),
    },
    { at: GATE, width, land: false },
  );
  return { page, address: () => page.querySelector("[data-where]")?.textContent };
};
const failing = { source: "boot", phase: "error", audience: "player" } as const;

afterEach(async () => {
  await leaveLauncherPages();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  useAccountStore.getState().setGameplayAccount(null, null);
  useConnectStore.setState(useConnectStore.getInitialState());
});

const answerSignOut = (status: number) => {
  const asked = vi.fn(async (input: string | URL | Request) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), "http://localhost");
    return pathname.endsWith("/auth/sign-out")
      ? Response.json({}, { status })
      : Response.json({ error: "not_found" }, { status: 404 });
  });
  vi.stubGlobal("fetch", asked);
  return asked;
};

const standRemoved = async () => {
  markGameplayAccountUnavailable(new DeviceRemovedError("0x1"));
  const { provisioningError: accountError } = useAccountStore.getState();
  const { page } = await stand(
    doorwayView({ source: "boot", phase: "reconnect_required", audience: "player", accountError }),
    null,
    390,
  );
  return page;
};

it("tells a removed device so in words, and leads it to sign in again as a new device", async () => {
  localStorage.setItem("realms:device-key", "old");
  const asked = answerSignOut(200);
  const page = await standRemoved();
  expect(dialogIn(page)!.textContent).toContain(words.profile.deviceRemovedLine);
  expect(buttonSaying(page, words.tryAgain)).toBeUndefined();
  await press(page, words.profile.signInAgain);
  expect(localStorage.getItem("realms:device-key")).toBeNull();
  expect(asked).toHaveBeenCalledOnce();
  await settled(() => expect(useConnectStore.getState().request).toEqual({ next: null }));
});

it("says plainly when a removed device could not be signed out", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  answerSignOut(503);
  const page = await standRemoved();
  await press(page, words.profile.signInAgain);
  await settled(() => expect(dialogIn(page)!.textContent).toContain(failureLine("identity")));
  expect(useConnectStore.getState().request).toBeNull();
});

it("asks nothing while the match loads", async () => {
  const { page } = await stand(doorwayView({ source: "boot", phase: "initial_sync", audience: "player" }));
  expect(dialogIn(page)).toBeNull();
});

it("says the map could not be drawn and offers the realm beside Try again", async () => {
  const { page } = await stand(doorwayView({ ...failing, failedScene: "map", realmCanOpen: true }));
  expect(dialogIn(page)!.textContent).toContain(words.doorway.mapNotDrawn);
  await press(page, words.doorway.openRealm);
  expect(openRealm).toHaveBeenCalledOnce();
  await press(page, words.tryAgain);
  expect(retry).toHaveBeenCalledOnce();
});

it("offers the retry alone when no realm can be opened", async () => {
  const { page } = await stand(doorwayView({ ...failing, failedScene: "map", realmCanOpen: false }));
  expect(buttonSaying(page, words.doorway.openRealm)).toBeUndefined();
  await press(page, words.tryAgain);
  expect(retry).toHaveBeenCalledOnce();
});

it("leads a finished game to its Results", async () => {
  const { page, address } = await stand(doorwayView({ ...failing, ended: true }));
  expect(dialogIn(page)!.textContent).toContain(words.doorway.ended);
  await press(dialogIn(page)!, words.app.results);
  expect(address()).toBe(RESULTS);
});

it.each<[GameRefusal, string]>([
  ["release", words.doorway.gameRefused],
  ["older-numbers", words.doorway.gameOnOlderNumbers],
  ["graphics-blocked", words.doorway.graphicsBlocked],
])("says plainly why a game is refused (%s), with no retry, and leads back to the islands", async (refused, line) => {
  const { page, address } = await stand(doorwayView({ ...failing, refused }), null, 390);
  expect(dialogIn(page)!.textContent).toContain(line);
  expect(buttonSaying(page, words.tryAgain)).toBeUndefined();
  await press(dialogIn(page)!, words.back);
  expect(address()).toBe(ISLANDS_PATH);
});

it("offers a player with too many devices their devices alone, over the game they asked for", async () => {
  const { page, address } = await stand(
    doorwayView({
      source: "boot",
      phase: "reconnect_required",
      audience: "player",
      accountError: DEVICE_LIMIT_REACHED,
    }),
  );
  expect(buttonSaying(page, words.tryAgain)).toBeUndefined();
  await press(page, words.doorway.removeDevice);
  expect(dialogIn(page)!.getAttribute("aria-label")).toBe(words.profile.devices);
  expect(address()).toBeUndefined();
});

it.each([
  doorwayView({ source: "entry", phase: "waiting", audience: "player", signedIn: true }),
  doorwayView({ source: "boot", phase: "await_account", audience: "player", waiting: true }),
])("says when a game that has not started opens, and leads back to the islands", async (view) => {
  const now = 1_800_000_000;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now * 1000);
  const { page, address } = await stand(view, now + 9_000);
  expect(dialogIn(page)!.textContent).toContain(words.doorway.notStarted);
  expect(dialogIn(page)!.textContent).toContain(clockLine("starts", now + 9_000, now));
  await press(dialogIn(page)!, words.back);
  expect(address()).toBe(ISLANDS_PATH);
});
