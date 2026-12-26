import { act } from "react";
import { Link } from "react-router-dom";
import { afterEach, expect, it } from "vitest";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { frontierNotes } from "@/shell/news/newest-note";
import { settled } from "@/testing/launcher-page";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { isPlaceAddress } from "../places-route";
import { AddressedWindow } from "./addressed-window";
import { closeInbox, useInboxClosedOffPlaces } from "./inbox-open";
import { InboxOverPlaces } from "./inbox-window";
import { usePageBeneath } from "./page-beneath";

const Page = () => {
  const isPlace = isPlaceAddress(usePageBeneath().pathname);
  useInboxClosedOffPlaces(isPlace);
  return (
    <>
      <AddressedWindow />
      {isPlace && <InboxOverPlaces />}
      {["/scroll", "/terms", "/season"].map((path) => (
        <Link key={path} to={path} />
      ))}
    </>
  );
};

const follow = (link: string) =>
  act(async () => document.querySelector<HTMLAnchorElement>(`a[href="${link}"]`)!.click());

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

it.each([
  ["a link from outside", "/scroll"],
  ["the footer of a page that is no place", "/terms"],
])("opens the inbox on its newest news from %s", async (_, address) => {
  player = signInTestPlayer({ hasWallet: false, linked: null });
  page = await openWindowInTestPage(<Page />, address);
  if (address !== "/scroll") await follow("/scroll");
  await settled(() => expect(page.dialog()).not.toBeNull());
  expect(page.title()).toBe(words.inbox.title);
  expect(page.button(frontierNotes[0]!.title)!.getAttribute("aria-expanded")).toBe("true");
});

it("leaves no inbox waiting for a player who went to read a page and came back to a place", async () => {
  await openAt("/scroll");
  await follow("/terms");
  expect(page.dialog()).toBeNull();
  await follow("/season");
  expect(page.dialog()).toBeNull();
});
