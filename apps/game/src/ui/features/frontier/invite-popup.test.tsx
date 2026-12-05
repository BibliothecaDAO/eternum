import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const device = vi.hoisted(() => ({ state: "on" as "off" | "on", toggle: vi.fn() }));
vi.mock("@/hooks/context/identity-session", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/hooks/context/identity-session")>()),
  useIdentitySession: () => ({ status: "signed-in", session: { user: { realmsId: "0x7" } } }),
  notificationOwnerOf: () => "0x7",
  identityClient: {
    addOpeningProgress: (additions: { seen?: string[]; reached?: string[] }) => service.add(additions),
  },
}));
vi.mock("@/hooks/use-notification-preferences", () => ({
  useNotificationPreferences: () => ({ status: "ready", saved: { level: "important", revision: 1 }, save: vi.fn() }),
}));
vi.mock("@/shell/profile/this-device", () => ({ useThisDevice: () => device }));
vi.mock("@/pwa/install-state", () => ({ useInstall: () => ({ install: vi.fn() }) }));

import { accountAnswers, leaveThePage } from "@/shell/standing-prompts-fixture";
import { REFERRALS_PATH } from "@/shell/referrals/referrals-route";
import { loadOpening } from "@/ui/features/frontier/opening/opening-store";
import { ALERTS_POPUP, INVITE_POPUP_TITLE, NOT_NOW, REFERRALS_WORDS } from "@/ui/design-system/kit/words";
import { GAME_OPENS } from "@realms-world/identity";

import { AlertsPopup } from "./alerts-popup";
import { InvitePopup } from "./invite-popup";

let service = accountAnswers();
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let path = "";

const Where = () => {
  path = useLocation().pathname;
  return null;
};

beforeEach(() => {
  service = accountAnswers();
  device.state = "on";
  path = "";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  await leaveThePage("another");
});

const read = () => {
  const card = document.body.querySelector("[role='dialog']");
  return (
    card && {
      title: card.getAttribute("aria-label"),
      lines: [...card.querySelectorAll(".ui-confirm__body > span")].map((line) => line.textContent),
      buttons: [...card.querySelectorAll("button")].map((button) => button.textContent),
    }
  );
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
                <AlertsPopup clear={clear} />
                <InvitePopup clear={clear} />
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
  return draw(clear);
};

const reloadPage = async () => {
  await remount();
  await loadOpening(null);
  return draw();
};

const press = async (label: string) => {
  const button = [...document.body.querySelectorAll("button")].find((candidate) => candidate.textContent === label);
  await act(async () => button!.click());
};

const INVITE_CARD = {
  title: INVITE_POPUP_TITLE,
  lines: [INVITE_POPUP_TITLE, REFERRALS_WORDS.reward],
  buttons: [NOT_NOW, REFERRALS_WORDS.invite],
};

it("opens on the third game open, saying what a friend earns, with Not now and Invite friends", async () => {
  expect(await openGame()).toBeNull();
  expect(await openGame()).toBeNull();
  expect([...service.reached]).toEqual(GAME_OPENS.slice(0, 2));
  expect(await openGame()).toEqual(INVITE_CARD);
  expect([...service.reached]).toEqual([...GAME_OPENS]);
  expect([...service.seen]).toEqual(["invite-popup"]);
});

it("counts a reload of the same tab as the same open", async () => {
  expect(await openGame()).toBeNull();
  expect(await reloadPage()).toBeNull();
  expect(await reloadPage()).toBeNull();
  expect([...service.reached]).toEqual(GAME_OPENS.slice(0, 1));
});

it("counts no open while the map is not the player's own clear map", async () => {
  for (const _ of GAME_OPENS) expect(await openGame("same", false)).toBeNull();
  expect(service.reached.size).toBe(0);
});

it("counts the account's opens across its devices", async () => {
  await openGame();
  await openGame("another");
  expect(await openGame("another")).toEqual(INVITE_CARD);
});

it("is shown once: after Not now it stays closed on this device and on another", async () => {
  for (const _ of GAME_OPENS) await openGame();
  await press(NOT_NOW);
  expect(read()).toBeNull();
  expect(await openGame()).toBeNull();
  expect(await openGame("another")).toBeNull();
});

it("takes the player to the Referral Program page by Invite friends, and closes", async () => {
  for (const _ of GAME_OPENS) await openGame();
  await press(REFERRALS_WORDS.invite);
  expect(read()).toBeNull();
  expect(path).toBe(REFERRALS_PATH);
});

it("waits for the alerts popup to close, then opens alone", async () => {
  await openGame();
  await openGame();
  device.state = "off";
  expect((await openGame())?.title).toBe(ALERTS_POPUP.title);
  expect(document.body.querySelectorAll("[role='dialog']")).toHaveLength(1);
  await press(NOT_NOW);
  await act(async () => {});
  expect(read()).toEqual(INVITE_CARD);
  expect([...service.seen].sort()).toEqual(["alerts-popup", "invite-popup"]);
});
