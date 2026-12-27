import { act, useState } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { afterEach, expect, it } from "vitest";

import { useIdentitySessionStore } from "@/hooks/context/identity-session";
import { LEGAL_TEXTS } from "@/shell/legal";
import { frontierNotes } from "@/shell/news/newest-note";
import { PREREGISTRATION_RULES_PATH } from "@/shell/play/preregistration-route";
import { SHELL_ROUTE_PATHS } from "@/shell/shell-routes";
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

const Tower = () => {
  const [pressed, setPressed] = useState(false);
  return <button data-tower={pressed} onClick={() => setPressed(true)} />;
};

const PreRegistration = () => (
  <>
    <Routes location={usePageBeneath()}>
      <Route path={SHELL_ROUTE_PATHS["next-season"]} element={<Tower />} />
      <Route path="*" element={null} />
    </Routes>
    <AddressedWindow />
    <Link to={PREREGISTRATION_RULES_PATH} />
  </>
);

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
  ["a page a player reads", "/terms"],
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
  await settled(() => expect(page.title()).toBe(LEGAL_TEXTS.terms.title));
  await follow("/season");
  expect(page.dialog()).toBeNull();
});

it("keeps the tower a player pressed while they read the pre-registration rules", async () => {
  player = signInTestPlayer({ hasWallet: false, linked: null });
  window.history.replaceState(null, "", SHELL_ROUTE_PATHS["next-season"]);
  page = await openWindowInTestPage(<PreRegistration />, SHELL_ROUTE_PATHS["next-season"], 390, true);
  const tower = () => document.querySelector<HTMLButtonElement>("[data-tower]");
  await act(async () => tower()!.click());
  await follow(PREREGISTRATION_RULES_PATH);
  await settled(() => expect(page.title()).toBe(LEGAL_TEXTS["preregistration-rules"].title));
  await act(async () => page.button(words.close)!.click());
  await settled(() => expect(page.dialog()).toBeNull());
  expect(tower()!.dataset.tower).toBe("true");
});
