import { afterEach, expect, it } from "vitest";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { openLauncherPage, leaveLauncherPages, settled } from "@/testing/launcher-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { words } from "@/ui/design-system/kit/words";

import { LauncherChat } from "./launcher-chat";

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

it("opens the chat in the strip's place, and brings the strip back when the chat closes", async () => {
  player = signInTestPlayer();
  const page = await stand(1440);
  strips(page)[0]!.click();
  await settled(() => expect(page.querySelector(`button[aria-label="${words.close}"]`)).not.toBeNull());
  expect(strips(page)).toEqual([]);
  page.querySelector<HTMLButtonElement>(`button[aria-label="${words.close}"]`)!.click();
  await settled(() => expect(strips(page)).toHaveLength(1));
});
