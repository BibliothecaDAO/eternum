import { act } from "react";
import { useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { formatDuration, sharedWords } from "@bibliothecadao/types";

import { frontierChanges, frontierNotes } from "@/shell/news/newest-note";
import { WALLET_PATH } from "@/shell/profile/settings-route";
import { lordsTextOf } from "@/shell/value/ledger";
import { SeasonRewardContext, type SeasonRewardState } from "@/shell/value/season-reward-context";
import { pressEscape } from "@/testing/launcher-page";
import { nonEmpty } from "@/testing/non-empty";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import type { InboxTab } from "./inbox-open";
import { InboxWindow } from "./inbox-window";

const PRIZE = 1_420n * 10n ** 18n;
const DAY = 86_400;
const owed = { seasonTitle: "Season 12", lords: PRIZE, deadline: 5 * DAY, secondsLeft: 5 * DAY, urgent: false };
const onClose = vi.fn();
let page: Awaited<ReturnType<typeof openWindowInTestPage>>;

const Where = () => {
  const { pathname, hash } = useLocation();
  return <output data-at>{`${pathname}${hash}`}</output>;
};
const openInbox = async (tab: InboxTab, prize: SeasonRewardState | null = null, width = 390) => {
  page = await openWindowInTestPage(
    <SeasonRewardContext.Provider value={prize}>
      <InboxWindow tab={tab} onClose={onClose} />
      <Where />
    </SeasonRewardContext.Provider>,
    "/",
    width,
  );
};

afterEach(async () => {
  await page.close();
  onClose.mockClear();
});

it("tells what will come when nothing waits", async () => {
  await openInbox("gifts");
  expect(page.text()).toContain(words.inbox.empty);
  expect(page.button(words.linkWallet)).toBeUndefined();
});

it("tells a won prize, its time left, and leads to the wallet it goes to", async () => {
  await openInbox("gifts", { ...owed, status: "waiting" });
  for (const told of [
    `${lordsTextOf(PRIZE)} ${sharedWords.lords}`,
    words.inbox.prizeWhy(owed.seasonTitle),
    words.inbox.left(formatDuration(5 * DAY)),
  ])
    expect(page.text()).toContain(told);
  await page.press(words.linkWallet);
  expect(document.querySelector("[data-at]")!.textContent).toBe(WALLET_PATH);
  expect(onClose).toHaveBeenCalledOnce();
});

it("asks nothing more once the prize is on its way", async () => {
  await openInbox("gifts", { ...owed, status: "sending", wallet: "0x1" });
  expect(page.text()).toContain(words.inbox.onTheWay);
  expect(page.button(words.linkWallet)).toBeUndefined();
});

it("tells each news in a line, and what changed once its line is pressed", async () => {
  await openInbox("news");
  for (const { title, summary } of nonEmpty(frontierNotes)) expect(page.text()).toContain(`${title}${summary}`);
  const { title: change } = frontierChanges(frontierNotes[1]!)[0]!;
  expect(page.text()).not.toContain(change);
  await page.press(frontierNotes[1]!.title);
  expect(page.text()).toContain(change);
  await page.press(frontierNotes[1]!.title);
  expect(page.text()).not.toContain(change);
});

it("tells a long update's changes under the system each belongs to", async () => {
  const grouped = frontierNotes.find((note) => frontierChanges(note).some(({ group }) => group !== undefined))!;
  await openInbox("news");
  await page.press(grouped.title);
  for (const { group, title } of nonEmpty(frontierChanges(grouped))) expect(page.text()).toContain(group ?? title);
});

it("closes on Escape and on a press outside it, with an X on a phone alone", async () => {
  await openInbox("news", null, 1440);
  expect(page.button(words.close)).toBeUndefined();
  await pressEscape();
  expect(onClose).toHaveBeenCalledTimes(1);
  await act(async () => page.dialog()!.parentElement!.click());
  expect(onClose).toHaveBeenCalledTimes(2);
  await page.close();
  await openInbox("news");
  await page.press(words.close);
  expect(onClose).toHaveBeenCalledTimes(3);
});
