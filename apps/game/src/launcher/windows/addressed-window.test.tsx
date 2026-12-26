import { act } from "react";
import { afterEach, expect, it } from "vitest";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { frontierNotes } from "@/shell/news/newest-note";
import { settled } from "@/testing/launcher-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { AddressedWindow } from "./addressed-window";
import { closeInbox } from "./inbox-open";
import { InboxOverPlaces } from "./inbox-window";

const Page = () => (
  <>
    <AddressedWindow />
    <InboxOverPlaces />
  </>
);

let player: ReturnType<typeof signInTestPlayer>;
let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
const openAt = async (address: string) => {
  player = signInTestPlayer({ hasWallet: false, linked: null });
  page = await openWindowInTestPage(<Page />, address);
  await settled(() => expect(page.dialog()).not.toBeNull());
};

afterEach(async () => {
  act(closeInbox);
  await page.close();
  player.leave();
  useIdentitySessionStore.setState({ status: "loading", session: null });
});

it.each([
  ["/profile#devices", words.profile.devices],
  ["/profile#delete-account", words.accountDeletion.title],
])("opens Settings with its own row unfolded: %s", async (address, line) => {
  await openAt(address);
  expect(page.title()).toBe(words.profile.settings);
  expect(page.button(line)!.getAttribute("aria-expanded")).toBe("true");
});

it("opens the inbox on its newest news", async () => {
  await openAt("/scroll");
  expect(page.title()).toBe(words.inbox.title);
  expect(page.button(frontierNotes[0]!.title)!.getAttribute("aria-expanded")).toBe("true");
});
