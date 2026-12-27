import { act } from "react";
import { Routes, Route } from "react-router-dom";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { openLauncherPage, leaveLauncherPages, settled } from "@/testing/launcher-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import type { Place } from "@/three/launcher/place";
import { words } from "@/ui/design-system/kit/words";

import { useStandingPlace } from "../standing";
import { usePlaceDoors } from "../use-place-doors";
import { AddressedWindow } from "./addressed-window";
import { AddressedChat, LauncherChat } from "./launcher-chat";
import { usePageBeneath } from "./page-beneath";

let player: ReturnType<typeof signInTestPlayer>;
const stand = async (width: number) =>
  (await openLauncherPage({ "/": <LauncherChat /> }, { at: "/", width, land: false })).page;
const strips = (page: Element) => [...page.querySelectorAll<HTMLButtonElement>("[data-chat-strip]")];

afterEach(async () => {
  await leaveLauncherPages();
  player.leave();
});

it("stands the closed chat once at the foot of a computer, and never on a phone, whose bar holds Chat", async () => {
  player = signInTestPlayer();
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  expect(strips(await stand(1440)).map(({ textContent }) => textContent)).toEqual([words.chat.signInToChat]);
  await leaveLauncherPages();
  expect(strips(await stand(390))).toEqual([]);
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

it("leaves the phone's bar within reach while the chat is open, and Escape closes the chat", async () => {
  player = signInTestPlayer();
  const close = vi.fn();
  const { page } = await openLauncherPage(
    {
      "/": (
        <>
          <button>Elsewhere</button>
          <AddressedChat onClose={close} />
        </>
      ),
    },
    { at: "/", width: 390, land: false },
  );
  await settled(() => expect(page.querySelector("[data-chat-pane]")).not.toBeNull());
  const elsewhere = page.querySelector("button")!;
  expect(elsewhere.closest("[inert]")).toBeNull();
  const over: string[] = [];
  for (let box = page.querySelector("[data-chat-pane]")!.parentElement!; box !== page; box = box.parentElement!)
    over.push(box.style.pointerEvents);
  expect(over).not.toContain("auto");
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  expect(close).toHaveBeenCalledOnce();
});

const ChatDoor = () => {
  const { doors, follow } = usePlaceDoors();
  return (
    <button aria-pressed={doors.chat.isOpen} onClick={() => follow(doors.chat.href)}>
      {doors.chat.word}
    </button>
  );
};
const HomeUnderWindows = () => (
  <>
    <Routes location={usePageBeneath()}>
      <Route path="*" element={<ChatDoor />} />
    </Routes>
    <AddressedWindow />
  </>
);

it("lights the bar's Chat while the chat is open, and a second press closes it for good", async () => {
  player = signInTestPlayer();
  const { page } = await openLauncherPage(
    { "*": <HomeUnderWindows /> },
    { at: "/", width: 390, land: false, ownHistory: true },
  );
  const chat = page.querySelector("button")!;
  const shows = (open: boolean) =>
    settled(() =>
      expect([page.querySelector("[data-chat-pane]") !== null, chat.getAttribute("aria-pressed")]).toEqual([
        open,
        String(open),
      ]),
    );
  await shows(false);
  for (const open of [true, false, true, false]) {
    act(() => chat.click());
    await shows(open);
  }
});
