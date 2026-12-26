import { afterEach, expect, it, vi } from "vitest";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { openLauncherPage, leaveLauncherPages, settled } from "@/testing/launcher-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { words } from "@/ui/design-system/kit/words";

import { AddressedChat, LauncherChat } from "./launcher-chat";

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

it("opens the chat over the strip, which stays and closes it", async () => {
  player = signInTestPlayer();
  const page = await stand(1440);
  strips(page)[0]!.click();
  await settled(() => expect(page.querySelector("[data-chat-pane]")).not.toBeNull());
  expect(strips(page)).toHaveLength(1);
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
