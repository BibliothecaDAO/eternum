import { nativeFragmentConstants } from "@bibliothecadao/eternum/game-client";
import { act } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useInstallState } from "@/pwa/install-state";
import { PwaUpdateRuntime } from "@/pwa/pwa-update-prompt";
import { frontierNotes } from "@/shell/news/newest-note";
import { leaveLauncherPages, standWithNoLand } from "@/testing/launcher-page";
import { openWindowInTestPage } from "@/testing/small-window";
import { releaseWaiting, withdrawRelease, workerServing } from "@/testing/waiting-release";
import { words } from "@/ui/design-system/kit/words";
import { pageNavigation } from "@/utils/page-navigation";

import { useStandingPlace } from "../standing";
import { InstallCard } from "./install-card";
import { LostPage } from "./lost-page";
import { MessageCard } from "./message-card";
import { NewsCard } from "./news-card";
import { RedeemedCard } from "./reward-card";
import { UpdateCard } from "./update-card";

const { SEAL_DAILY_QUEST_FRAGMENTS } = nativeFragmentConstants;

const said = (dialog: HTMLElement) =>
  [...dialog.querySelectorAll("button")].map((button) => button.getAttribute("aria-label") ?? button.textContent);
const escape = () =>
  act(async () => {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
  });

beforeEach(() => {
  standWithNoLand();
  useStandingPlace.setState({ drawn: true });
});
afterEach(async () => {
  await leaveLauncherPages();
  useInstallState.setState({ steps: false });
  withdrawRelease();
  vi.restoreAllMocks();
});

const openMessage = async (action?: { label: string; press: () => void }) => {
  const closed: string[] = [];
  const window = await openWindowInTestPage(
    <MessageCard
      name="invite-popup"
      title={words.invitePopupTitle}
      painting="season-citadel"
      focus={[0.5, 0.3]}
      medal="fragment"
      lines={[{ text: words.referrals.reward }]}
      action={action}
      close={() => closed.push("closed")}
    />,
  );
  return { closed, window };
};

it("puts a message off with its cross and acts with its one button", async () => {
  const pressed: string[] = [];
  const { closed, window } = await openMessage({ label: words.referrals.invite, press: () => pressed.push("invited") });
  expect(window.text()).toContain(words.referrals.reward);
  expect(said(window.dialog()!)).toEqual([words.notNow, words.referrals.invite]);
  await window.press(words.referrals.invite);
  expect([pressed, closed]).toEqual([["invited"], []]);
  await window.press(words.notNow);
  expect(closed).toEqual(["closed"]);
});

it("closes on OK when it asks nothing, and on Escape", async () => {
  const { closed, window } = await openMessage();
  await window.press(words.ok);
  await escape();
  expect(closed).toEqual(["closed", "closed"]);
});

it("offers a ready update once a place is drawn and no other window is open", async () => {
  useStandingPlace.setState({ drawn: false });
  useInstallState.setState({ steps: true });
  releaseWaiting();
  const window = await openWindowInTestPage(
    <>
      <PwaUpdateRuntime />
      <InstallCard />
      <UpdateCard />
    </>,
  );
  const dialogs = () => [...document.querySelectorAll('[role="dialog"]')].map((one) => one.getAttribute("aria-label"));
  await act(async () => useStandingPlace.setState({ drawn: true }));
  expect(dialogs()).toEqual([words.appState.addToDock]);
  await window.press(words.ok);
  await vi.waitFor(() => expect(dialogs()).toEqual([words.appState.updateReady]));
  await window.press(words.later);
  expect(dialogs()).toEqual([]);
});

it("takes the worker that waits at the press of Update, not the one first offered", async () => {
  const registration = releaseWaiting();
  const reload = vi.spyOn(pageNavigation, "reload").mockImplementation(() => {});
  const window = await openWindowInTestPage(
    <>
      <PwaUpdateRuntime />
      <UpdateCard />
    </>,
  );
  await vi.waitFor(() => expect(window.title()).toBe(words.appState.updateReady));
  const replacement = workerServing("release-c");
  registration.waiting = replacement;
  await window.press(words.appState.update);
  expect(replacement.postMessage).toHaveBeenCalledWith({ type: "SKIP_WAITING" });
  expect(reload).toHaveBeenCalledOnce();
  expect(window.button(words.appState.updating)?.disabled).toBe(true);
});

it("lists a browser's own install steps, in order", async () => {
  useInstallState.setState({ steps: true });
  const window = await openWindowInTestPage(<InstallCard />);
  expect(window.text()).toContain(`1${words.appState.file}2${words.appState.addToDock}`);
});

it("tells an unknown address there is nothing here, and both its ways out lead home", async () => {
  for (const way of [words.app.play, words.close]) {
    const window = await openWindowInTestPage(<LostPage />, "/nowhere");
    expect(window.text()).toContain(words.appState.nothingHereLine);
    await window.press(way);
    expect(globalThis.window.location.pathname).toBe("/");
    await window.close();
  }
});

it("opens the newest update's note from its card, then closes both", async () => {
  const closed = vi.fn();
  const window = await openWindowInTestPage(<NewsCard close={closed} />);
  expect(window.text()).toContain(frontierNotes[0]!.summary);
  await window.press(words.news.open);
  expect(window.dialog()!.querySelector("article")?.getAttribute("aria-label")).toBe(frontierNotes[0]!.title);
  expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  expect(closed).not.toHaveBeenCalled();
  await window.press(words.close);
  expect(closed).toHaveBeenCalledOnce();
});

const KNIGHT_SKINS = `${words.armySkins.sealSkins(4)}${words.armySkins.sealSkinsLine}`;
it.each([
  [
    50,
    [
      KNIGHT_SKINS,
      `+50%${words.shop.questBonus(null)}`,
      `+${SEAL_DAILY_QUEST_FRAGMENTS}${words.shop.questFragments(null)}`,
    ],
  ],
  [null, [KNIGHT_SKINS, `+${SEAL_DAILY_QUEST_FRAGMENTS}${words.shop.questFragments(null)}`]],
])("lists what a redeemed Seal grants with a quest bonus of %s, and Collect closes it", async (bonus, rewards) => {
  const collected = vi.fn();
  const window = await openWindowInTestPage(
    <RedeemedCard granted="seal" questBonusPercent={bonus} onCollect={collected} />,
  );
  expect([...window.dialog()!.querySelectorAll("[data-reward]")].map((row) => row.textContent)).toEqual(rewards);
  await window.press(words.shop.collect);
  expect(collected).toHaveBeenCalledOnce();
});
