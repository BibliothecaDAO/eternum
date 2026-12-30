import { CHAT_PATH } from "@bibliothecadao/notifications";
import { act } from "react";
import { Routes, Route, useLocation, useNavigate } from "react-router-dom";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";

import * as soundCues from "@/audio/sound-cues";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { buttonSaying, openLauncherPage, leaveLauncherPages, settled } from "@/testing/launcher-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import type { Place } from "@/three/launcher/place";
import { words } from "@/ui/design-system/kit/words";

import { useStandingPlace } from "../standing";
import { usePlaceDoors } from "../use-place-doors";
import { AddressedWindow } from "./addressed-window";
import { LauncherChat } from "./launcher-chat";
import { InboxOverPlaces } from "./inbox-window";
import { closeChat, closeInbox } from "./place-dock";
import { usePageBeneath } from "./page-beneath";

let player: ReturnType<typeof signInTestPlayer>;
const stand = async (width: number) =>
  (await openLauncherPage({ "/": <LauncherChat /> }, { at: "/", width, land: false })).page;
const strips = (page: Element) => [...page.querySelectorAll<HTMLButtonElement>("[data-chat-strip]")];

afterEach(async () => {
  await leaveLauncherPages();
  act(closeChat);
  act(closeInbox);
  player.leave();
});

it("stands the closed chat once at the foot of a computer, and never on a phone, whose bar holds Chat", async () => {
  player = signInTestPlayer();
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  expect(strips(await stand(1440)).map(({ textContent }) => textContent)).toEqual([words.chat.signInToChat]);
  await leaveLauncherPages();
  expect(strips(await stand(390))).toEqual([]);
});

it("offers the closed chat only after identity is known", async () => {
  player = signInTestPlayer();
  const failure = new Error("503");
  vi.spyOn(identityClient, "getSession").mockRejectedValue(failure);
  useIdentitySessionStore.setState({ status: "loading", session: null, error: failure });
  const page = await stand(1440);
  expect(strips(page)).toHaveLength(0);
  act(() => useIdentitySessionStore.getState().applySession(null));
  await settled(() => expect(strips(page).map(({ textContent }) => textContent)).toEqual([words.chat.signInToChat]));
});

it("takes the closed chat away while the mist covers, and brings it back with the place", async () => {
  player = signInTestPlayer();
  const page = await stand(1440);
  const before = useStandingPlace.getState();
  onTestFinished(() => useStandingPlace.setState(before));
  await act(async () => useStandingPlace.setState({ wanted: "victory", opened: true, standing: null }));
  expect(strips(page)).toEqual([]);
  await act(async () => useStandingPlace.setState({ standing: { name: "victory", place: {} as Place } }));
  expect(strips(page)).toHaveLength(1);
});

it("opens the chat over the strip, which stays and closes it", async () => {
  player = signInTestPlayer();
  const page = await stand(1440);
  strips(page)[0]!.click();
  await settled(() => expect(page.querySelector("[data-chat-pane]")).not.toBeNull());
  expect(strips(page)).toHaveLength(1);
  strips(page)[0]!.click();
  await settled(() => expect(page.querySelector("[data-chat-pane]")).toBeNull());
});

it("sounds once, as loud as pointing at a place, when a press opens the docked chat and when one closes it", async () => {
  player = signInTestPlayer();
  const page = await stand(1440);
  const heard = vi.spyOn(soundCues, "playSound").mockImplementation(() => {});
  const clock = vi.spyOn(performance, "now").mockReturnValue(1_000);
  onTestFinished(() => [heard, clock].forEach((spy) => spy.mockRestore()));
  for (const isOpen of [true, false]) {
    heard.mockClear();
    strips(page)[0]!.click();
    await settled(() => expect(page.querySelector("[data-chat-pane]") !== null).toBe(isOpen));
    expect(heard.mock.calls.map(([, options]) => options)).toEqual([{ asLoudAs: "ui.point" }]);
  }
});

it.each(["anonymous", "loading"] as const)("folds a chat left open by a player who is now %s", async (status) => {
  player = signInTestPlayer();
  const page = await stand(1440);
  strips(page)[0]!.click();
  await settled(() => expect(page.querySelector("[data-chat-pane]")).not.toBeNull());
  act(() => useIdentitySessionStore.setState({ status, session: null }));
  await settled(() => expect(strips(page)[0]!.disabled).toBe(false));
  strips(page)[0]!.click();
  await settled(() => expect(page.querySelector("[data-chat-pane]")).toBeNull());
});

const Doors = () => {
  const { doors, follow, inbox } = usePlaceDoors();
  const navigate = useNavigate();
  return (
    <>
      {[doors.chat, doors.season].map(({ word, href, isOpen }) => (
        <button key={href} aria-pressed={isOpen} onClick={() => follow(href)}>
          {word}
        </button>
      ))}
      <button onClick={() => navigate(CHAT_PATH)}>{CHAT_PATH}</button>
      <button onClick={() => follow(inbox.href)}>{inbox.word}</button>
    </>
  );
};
const Address = () => <output>{useLocation().pathname}</output>;
const PlacesUnderWindows = () => (
  <>
    <Routes location={usePageBeneath()}>
      <Route path="*" element={<Doors />} />
    </Routes>
    <Address />
    <LauncherChat />
    <AddressedWindow />
  </>
);
it.each([390, 1440])("gives the corner to the last of Chat and Inbox pressed at %i", async (width) => {
  player = signInTestPlayer();
  const { page } = await openLauncherPage(
    {
      "/": (
        <>
          <Doors />
          <LauncherChat />
          <InboxOverPlaces />
        </>
      ),
    },
    { at: "/", width, land: false },
  );
  const chat = () => (width === 390 ? buttonSaying(page, words.placeBar.chat)! : strips(page)[0]!);
  const inbox = buttonSaying(page, words.inbox.title)!;
  const check = (showChat: boolean) =>
    settled(() => {
      expect(page.querySelector("[data-chat-pane]") !== null).toBe(showChat);
      expect(page.querySelector(`[aria-label="${words.inbox.title}"][role="tablist"]`) !== null).toBe(!showChat);
    });
  act(() => chat().click());
  await check(true);
  act(() => inbox.click());
  await check(false);
  act(() => chat().click());
  await check(true);
});

const standAt = async (at: string, width = 390) => {
  player = signInTestPlayer();
  window.history.replaceState(null, "", at);
  const { page } = await openLauncherPage(
    { "*": <PlacesUnderWindows /> },
    { at, width, land: false, ownHistory: true },
  );
  const chat = buttonSaying(page, words.placeBar.chat)!;
  const season = buttonSaying(page, words.placeBar.season)!;
  const link = buttonSaying(page, CHAT_PATH)!;
  const isChatShown = () => page.querySelector("[data-chat-pane]") !== null;
  const address = () => page.querySelector("output")!.textContent;
  return { page, chat, season, link, isChatShown, address };
};

it("draws a phone's chat in the press itself, over the place it was pressed on, and a second press closes it", async () => {
  const { chat, isChatShown, address } = await standAt("/season");
  expect(isChatShown()).toBe(false);
  for (const open of [true, false, true, false]) {
    act(() => chat.click());
    expect([isChatShown(), chat.getAttribute("aria-pressed"), address()]).toEqual([open, String(open), "/season"]);
    await settled(() => expect(window.history.state?.kitSheets?.length ?? 0).toBe(open ? 1 : 0));
  }
});

it.each(["/season", "/"])("closes a phone's chat when Season is pressed under it, from %s", async (from) => {
  const { chat, season, isChatShown, address } = await standAt(from);
  act(() => chat.click());
  expect(isChatShown()).toBe(true);
  act(() => season.click());
  await settled(() => expect([isChatShown(), address()]).toEqual([false, "/season"]));
});

it("keeps a desktop Chat link reloadable until the strip closes it", async () => {
  const { page, isChatShown, address } = await standAt(CHAT_PATH, 1440);
  await settled(() => expect([isChatShown(), address()]).toEqual([true, CHAT_PATH]));
  act(() => strips(page)[0]!.click());
  await settled(() => expect([isChatShown(), address()]).toEqual([false, "/"]));
  act(() => strips(page)[0]!.click());
  await settled(() => expect([isChatShown(), address()]).toEqual([true, "/"]));
});

it("keeps a linked desktop chat beside Season when leaving Home", async () => {
  const { season, isChatShown, address } = await standAt(CHAT_PATH, 1440);
  await settled(() => expect([isChatShown(), address()]).toEqual([true, CHAT_PATH]));
  act(() => season.click());
  await settled(() => expect([isChatShown(), address()]).toEqual([true, "/season"]));
});

it.each([CHAT_PATH, "/cosmetics"])(
  "reaches Season when the same press dismisses a linked desktop chat from %s",
  async (from) => {
    const { season, link, isChatShown, address } = await standAt(from, 1440);
    if (from !== CHAT_PATH) act(() => link.click());
    await settled(() => expect([isChatShown(), address()]).toEqual([true, CHAT_PATH]));
    const closed = new Promise<void>((done) => {
      const back = () => {
        if (window.location.pathname !== from) return;
        window.removeEventListener("popstate", back);
        done();
      };
      window.addEventListener("popstate", back);
      onTestFinished(() => window.removeEventListener("popstate", back));
    });
    for (const type of ["pointerdown", "pointerup"])
      act(() => {
        season.dispatchEvent(new MouseEvent(type, { bubbles: true }));
      });
    act(() => season.click());
    await act(() => closed);
    await settled(() => expect([isChatShown(), address()]).toEqual([false, "/season"]));
  },
);

it("opens the chat over Home from a /chat link on a phone", async () => {
  const { isChatShown, address } = await standAt("/chat");
  await settled(() => expect([isChatShown(), address()]).toEqual([true, "/"]));
});

it.each(["/p/0xa1", "/referrals"])("keeps open on a phone the chat a link asked for over %s", async (from) => {
  const { link, isChatShown, address } = await standAt(from);
  const linkLeft = new Promise((left) => window.addEventListener("popstate", left, { once: true }));
  act(() => link.click());
  await act(() => linkLeft);
  await settled(() => expect([isChatShown(), address()]).toEqual([true, from]));
  await settled(() => expect(window.history.state?.kitSheets?.length).toBe(1));
  act(() => window.history.back());
  await settled(() => expect([isChatShown(), address()]).toEqual([false, from]));
});

it("leaves the phone's bar within reach while the chat is open, and Escape closes the chat", async () => {
  const { page, chat, isChatShown } = await standAt("/");
  act(() => chat.click());
  expect(isChatShown()).toBe(true);
  expect(chat.closest("[inert]")).toBeNull();
  const over: string[] = [];
  for (let box = page.querySelector("[data-chat-pane]")!.parentElement!; box !== page; box = box.parentElement!)
    over.push(box.style.pointerEvents);
  expect(over).not.toContain("auto");
  act(() => void window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(isChatShown()).toBe(false);
});
