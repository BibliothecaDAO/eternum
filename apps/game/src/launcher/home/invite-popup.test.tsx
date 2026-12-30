import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { accountAnswers, ClearPlace, leaveThePage } from "@/shell/standing-prompts-fixture";
import { useCountGameOpen } from "@/shell/referrals/invite-ask";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { loadOpening } from "@/ui/features/frontier/opening/opening-store";
import { words } from "@/ui/design-system/kit/words";
import { GAME_OPENS, type Session } from "@realms-world/identity";

import { InvitePopup } from "./invite-popup";

const PLAYER = "0x7";
const SESSION = {
  session: { id: "s", expiresAt: "2026-12-01T00:00:00Z", userId: PLAYER },
  user: { id: PLAYER, realmsId: PLAYER, name: "Player", email: "player@mail.test" },
} satisfies Session;

const HOUR = 60 * 60_000;

let service = accountAnswers();
let now = 0;
let visibility: DocumentVisibilityState = "visible";
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let path = "";

const Where = () => {
  path = useLocation().pathname;
  return null;
};

const PlayedMatch = ({ clear }: { clear: boolean }) => {
  useCountGameOpen(clear);
  return null;
};

beforeEach(() => {
  standGameInterfaceInTestPage();
  service = accountAnswers();
  path = "";
  now = Date.parse("2026-12-05T12:00:00Z");
  visibility = "visible";
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  vi.spyOn(identityClient, "getSession").mockResolvedValue(SESSION);
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => service.add(additions));
  useIdentitySessionStore.getState().applySession(SESSION);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  await leaveThePage("another");
  vi.restoreAllMocks();
});

const read = () => {
  const card = document.body.querySelector("[role='dialog']");
  return card && { title: card.getAttribute("aria-label"), says: card.textContent };
};

const draw = async (clear = true) => {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={["/play"]}>
        <Routes>
          <Route
            path="*"
            element={
              <>
                <Where />
                <PlayedMatch clear={clear} />
                <ClearPlace place="home" />
                <InvitePopup />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    ),
  );
  await act(async () => {});
  await act(async () => {});
  return read();
};

const remount = async () => {
  await act(async () => root.unmount());
  root = createRoot(container);
};

const openGame = async (where: "same" | "another" = "same", clear = true) => {
  await remount();
  await leaveThePage(where);
  now += HOUR;
  return draw(clear);
};

const returnToTheKeptTab = async () => {
  await remount();
  await loadOpening(null);
  now += HOUR;
  return draw();
};

const lookAway = async (minutes: number) => {
  visibility = "hidden";
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  now += minutes * 60_000;
  visibility = "visible";
  await act(async () => document.dispatchEvent(new Event("visibilitychange")));
  await act(async () => {});
  await act(async () => {});
  return read();
};

const openGameUntilLast = async () => {
  for (let open = 1; open < GAME_OPENS.length; open += 1) await openGame();
  return openGame();
};

const reloadPage = async () => {
  await remount();
  await loadOpening(null);
  return draw();
};

const press = async (label: string) => {
  const button = [...document.body.querySelectorAll("button")].find(
    (candidate) => (candidate.getAttribute("aria-label") ?? candidate.textContent) === label,
  );
  await act(async () => button!.click());
};

const INVITE_CARD = {
  title: words.invitePopupTitle,
  says: `${words.footer.realms}${words.invitePopupTitle}${words.referrals.reward}${words.referrals.invite}`,
};

it("opens on the last counted game open, saying what a friend earns, with Invite friends", async () => {
  expect(await openGame()).toBeNull();
  expect(await openGame()).toBeNull();
  expect([...service.reached]).toEqual(GAME_OPENS.slice(0, 2));
  expect(await openGame()).toEqual(INVITE_CARD);
  expect([...service.reached]).toEqual([...GAME_OPENS]);
  expect([...service.seen]).toEqual(["invite-popup"]);
});

it("counts a reload within ten minutes as the same open", async () => {
  expect(await openGame()).toBeNull();
  expect(await reloadPage()).toBeNull();
  expect(await reloadPage()).toBeNull();
  expect([...service.reached]).toEqual(GAME_OPENS.slice(0, 1));
});

it("counts the player's return to a tab the browser kept as a new open, an hour later", async () => {
  expect(await openGame()).toBeNull();
  expect(await returnToTheKeptTab()).toBeNull();
  expect(await returnToTheKeptTab()).toEqual(INVITE_CARD);
});

it("counts the game coming back into view after ten minutes away as a new open, and a short look away as none", async () => {
  expect(await openGame()).toBeNull();
  expect(await lookAway(60)).toBeNull();
  expect(await lookAway(5)).toBeNull();
  expect([...service.reached]).toEqual(GAME_OPENS.slice(0, 2));
  expect(await lookAway(60)).toEqual(INVITE_CARD);
});

it("counts no open while the map is not the player's own clear map", async () => {
  expect(await openGame("same", false)).toBeNull();
  expect(await openGame("same", false)).toBeNull();
  expect(await openGame("same", false)).toBeNull();
  expect(service.reached.size).toBe(0);
});

it("counts the account's opens across its devices", async () => {
  await openGame();
  await openGame("another");
  expect(await openGame("another")).toEqual(INVITE_CARD);
});

it("is shown once: after Not now it stays closed on this device and on another", async () => {
  expect(await openGameUntilLast()).toEqual(INVITE_CARD);
  await press(words.notNow);
  expect(read()).toBeNull();
  expect(await openGame()).toBeNull();
  expect(await openGame("another")).toBeNull();
});

it("takes the player to the Referral Program page by Invite friends, and closes", async () => {
  expect(await openGameUntilLast()).toEqual(INVITE_CARD);
  await press(words.referrals.invite);
  expect(read()).toBeNull();
  expect(path).toBe(REFERRALS_PATH);
});

it("counts no open where the browser refuses storage, so it never mistakes one open for three", async () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("The operation is insecure.", "SecurityError");
  });
  expect(await openGame()).toBeNull();
  expect(await reloadPage()).toBeNull();
  expect(service.reached.size).toBe(0);
});
