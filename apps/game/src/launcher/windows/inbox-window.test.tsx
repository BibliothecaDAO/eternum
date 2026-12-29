import { type AccountHistory, inboxReadLine, STARKNET_WALLET_GRANT } from "@realms-world/identity";
import { act, useState } from "react";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatDate, formatDuration, sharedWords } from "@bibliothecadao/types";

import { HOW_TO_PLAY_BY_MODE } from "@/shell/community";
import { frontierChanges, frontierNotes } from "@/shell/news/newest-note";
import { identityClient } from "@/hooks/context/identity-session";
import { WALLET_PATH } from "@/shell/profile/settings-route";
import { SEASON_ONE } from "@/shell/season-tab/archive/season-one";
import { lordsTextOf } from "@/shell/value/ledger";
import {
  SeasonRewardContext,
  SeasonRewardReadContext,
  type SeasonRewardState,
} from "@/shell/value/season-reward-context";
import { pressEscape, settled } from "@/testing/launcher-page";
import { nonEmpty } from "@/testing/non-empty";
import { signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { failureLine } from "@/ui/design-system/kit/failure-lines";
import { words } from "@/ui/design-system/kit/words";
import { useOpeningStore } from "@/ui/features/frontier/opening/opening-store";

import { useInboxCount } from "./inbox-gifts";
import type { InboxTab } from "./place-dock";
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

const SENT_AT = Math.floor(Date.now() / 1000) - DAY;
const NO_HISTORY: AccountHistory = { purchases: [], credits: [], gifts: [], redeemed: [] };
const friendGift = (friend: string, amount: number, sentAt: number): AccountHistory["gifts"][number] => ({
  credit: `credit-${friend}`,
  chainId: "0x1",
  gameId: 7,
  past: false,
  reason: { kind: "friend", friend },
  fragments: { amount, sentAt },
});
const giveaway = (
  id: string,
  amount: number,
  createdAt: number,
  label = "Giveaway",
): AccountHistory["credits"][number] => ({
  id,
  chainId: "0x1",
  gameId: 7,
  kind: "fragments",
  amount,
  packId: null,
  codeKind: null,
  label,
  createdAt,
});
const paidAt = (at: number): SeasonRewardState => ({
  status: "paid",
  paidAt: at,
  seasonTitle: "Season 12",
  lords: PRIZE,
  wallet: "0x04a1000000009c2e",
  transactionUrl: null,
});
let bringPrize: (prize: SeasonRewardState) => void;
const InboxBeforeItsPrize = () => {
  const [prize, setPrize] = useState<SeasonRewardState | null>(null);
  bringPrize = setPrize;
  return (
    <SeasonRewardContext.Provider value={prize}>
      <SeasonRewardReadContext.Provider value={prize !== null}>
        <Badge />
        <InboxWindow tab="gifts" onClose={onClose} />
      </SeasonRewardReadContext.Provider>
    </SeasonRewardContext.Provider>
  );
};
const Badge = () => <output data-waiting>{useInboxCount().gifts}</output>;

describe("what the account received", () => {
  let player: ReturnType<typeof signInTestPlayer>;
  beforeEach(() => {
    localStorage.clear();
    useOpeningStore.setState(useOpeningStore.getInitialState(), true);
    player = signInTestPlayer();
    vi.spyOn(identityClient, "addOpeningProgress").mockResolvedValue({ reached: [], seen: [] });
  });
  afterEach(() => {
    player.leave();
    vi.restoreAllMocks();
  });
  const openReceived = async (history: AccountHistory | Error, prize: SeasonRewardState | null = null) => {
    const read = vi.spyOn(identityClient, "accountHistory");
    if (history instanceof Error) read.mockRejectedValue(history);
    else read.mockResolvedValue(history);
    page = await openWindowInTestPage(
      <SeasonRewardContext.Provider value={prize}>
        <Badge />
        <InboxWindow tab="gifts" onClose={onClose} />
      </SeasonRewardContext.Provider>,
    );
    return read;
  };
  const says = (line: string) => settled(() => expect(page.text()).toContain(line));
  const newMarks = () => page.text().replaceAll(words.inbox.news, "").split(words.inbox.isNew).length - 1;
  const badge = () => document.querySelector("[data-waiting]")!.textContent;

  it("adds up what several friends brought in one line, which opens on each friend, their Fragments and the day", async () => {
    await openReceived({
      ...NO_HISTORY,
      gifts: [friendGift("Mira", 100, SENT_AT), friendGift("Theo", 600, SENT_AT - DAY)],
    });
    await says("700 Fragments");
    await says(words.gifts.friendsReached(2));
    expect(page.text()).not.toContain("Theo");
    await page.press("700 Fragments");
    expect(page.text()).toContain(`Mira100 Fragments${formatDate(SENT_AT)}`);
    expect(page.text()).toContain(`Theo600 Fragments${formatDate(SENT_AT - DAY)}`);
  });

  it("names the one friend who brought Fragments, and adds up a giveaway sent in several parts", async () => {
    await openReceived({
      ...NO_HISTORY,
      gifts: [friendGift("Mira", 100, SENT_AT)],
      credits: [giveaway("one", 250, SENT_AT - DAY), giveaway("two", 50, SENT_AT - 2 * DAY)],
      redeemed: [{ kind: "seal", redeemedAt: SENT_AT - 3 * DAY }],
    });
    await says(words.gifts.friendReached("Mira"));
    await says("300 Fragments");
    await says(words.purchases.codeRedeemed);
    expect(page.text().indexOf("300 Fragments")).toBeGreaterThan(page.text().indexOf("Mira"));
  });

  it("adds up two redeemed codes of one kind in a line that opens on the day of each", async () => {
    const redeemed = [SENT_AT, SENT_AT - 2 * DAY].map((redeemedAt) => ({ kind: "seal" as const, redeemedAt }));
    await openReceived({ ...NO_HISTORY, redeemed });
    const both = words.inbox.times(sharedWords.ancientSeal.one, 2);
    await says(both);
    await page.press(both);
    for (const { redeemedAt } of nonEmpty(redeemed))
      expect(page.text()).toContain(`${sharedWords.ancientSeal.one}${formatDate(redeemedAt)}`);
  });

  it("lists the Fragments given for linking a Starknet wallet, by what they were for", async () => {
    await openReceived({ ...NO_HISTORY, credits: [giveaway("wallet", 100, SENT_AT, STARKNET_WALLET_GRANT.label)] });
    await says("100 Fragments");
    expect(page.text()).toContain(STARKNET_WALLET_GRANT.label);
  });

  it("names the season a past gift was for, and tells no number of a game that has no name", async () => {
    const { chainId, game_id: gameId } = SEASON_ONE;
    await openReceived({
      ...NO_HISTORY,
      credits: [
        { ...giveaway("season", 100, SENT_AT), chainId, gameId },
        { ...giveaway("unnamed", 250, SENT_AT - DAY), gameId: 9 },
      ],
    });
    await says(`100 FragmentsGiveaway · ${words.seasonNamed(1)}`);
    expect(page.text()).toMatch(/250 FragmentsGiveaway(?! ·)/);
  });

  it("calls only the last 7 days new at a first look, and anything that comes after it, whenever it is seen", async () => {
    const old = giveaway("old", 250, SENT_AT - 20 * DAY);
    await openReceived({ ...NO_HISTORY, credits: [old] });
    await says("250 Fragments");
    expect(newMarks()).toBe(0);
    await page.close();
    const mira = friendGift("Mira", 100, SENT_AT - 10 * DAY);
    await openReceived({ ...NO_HISTORY, credits: [old], gifts: [mira] });
    await says(words.gifts.friendReached("Mira"));
    expect(newMarks()).toBe(1);
  });

  it("marks what came since the last look as new, counts it on the inbox, and counts nothing once seen", async () => {
    const mira = friendGift("Mira", 100, SENT_AT);
    await openReceived({ ...NO_HISTORY, gifts: [mira] });
    await settled(() => expect(newMarks()).toBe(1));
    await settled(() => expect(badge()).toBe("0"));
    await page.close();
    await openReceived({ ...NO_HISTORY, gifts: [mira], credits: [giveaway("late", 420, SENT_AT + DAY)] });
    await says("420 Fragments");
    expect(newMarks()).toBe(1);
  });

  it.each([
    ["of last month as seen", 30, 0],
    ["of yesterday as new, though a gift of today was read before it", 2, 2],
  ])("marks a paid prize %s when it loads after the rest", async (_, days, marks) => {
    vi.spyOn(identityClient, "accountHistory").mockResolvedValue(
      marks === 0 ? NO_HISTORY : { ...NO_HISTORY, gifts: [friendGift("Mira", 100, SENT_AT)] },
    );
    page = await openWindowInTestPage(<InboxBeforeItsPrize />);
    await says(marks === 0 ? words.inbox.empty : words.gifts.friendReached("Mira"));
    await act(async () => bringPrize(paidAt(SENT_AT - (days - 1) * DAY)));
    await says(words.inbox.prizePaid("Season 12"));
    await settled(() => expect(badge()).toBe("0"));
    expect(newMarks()).toBe(marks);
  });

  it("calls nothing new before the account tells what was read on another device", async () => {
    let answer: (held: { reached: string[]; seen: string[] }) => void = () => {};
    vi.mocked(identityClient.addOpeningProgress).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await openReceived({ ...NO_HISTORY, gifts: [friendGift("Mira", 100, SENT_AT)] });
    await says(words.gifts.friendReached("Mira"));
    expect([badge(), newMarks()]).toEqual(["0", 0]);
    await act(async () => answer({ reached: [], seen: [inboxReadLine(SENT_AT)] }));
    expect([badge(), newMarks()]).toEqual(["0", 0]);
  });

  it("keeps a paid prize, with where it went and its transfer", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    const transactionUrl = "https://voyager.online/tx/0xabc";
    await openReceived(NO_HISTORY, {
      status: "paid",
      paidAt: SENT_AT,
      seasonTitle: "Season 12",
      lords: PRIZE,
      wallet: "0x04a1000000009c2e",
      transactionUrl,
    });
    const prize = `${lordsTextOf(PRIZE)} ${sharedWords.lords}`;
    await says(prize);
    expect(page.text()).toContain(words.inbox.prizePaid("Season 12"));
    expect(page.text()).toContain(formatDate(SENT_AT));
    await page.press(prize);
    expect(page.text()).toContain(words.inbox.sentToWallet);
    await page.press(words.inbox.seeTransfer);
    expect(opened).toHaveBeenCalledWith(transactionUrl, "_blank", "noopener,noreferrer");
  });

  it("never says nothing came while the history cannot be read, and reads it again when asked", async () => {
    const read = await openReceived(new Error("down"));
    await says(failureLine("gifts"));
    expect(page.text()).not.toContain(words.inbox.empty);
    read.mockResolvedValue(NO_HISTORY);
    await page.press(words.tryAgain);
    await says(words.inbox.empty);
  });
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

it("opens Frontier's guide from the full rules under its news", async () => {
  await openInbox("news");
  await page.press(frontierNotes[1]!.title);
  expect(page.button(words.news.fullRules)!.getAttribute("href")).toBe(HOW_TO_PLAY_BY_MODE.frontier);
});

it("tells a long update's changes under the system each belongs to", async () => {
  const grouped = frontierNotes.find((note) => frontierChanges(note).some(({ group }) => group !== undefined))!;
  await openInbox("news");
  await page.press(grouped.title);
  for (const { group, title } of nonEmpty(frontierChanges(grouped))) expect(page.text()).toContain(group ?? title);
});

it.each([390, 1440])("closes on Escape or a press outside and offers a cross only on phones at %ipx", async (width) => {
  await openInbox("news", null, width);
  await pressEscape();
  expect(onClose).toHaveBeenCalledTimes(1);
  await act(async () => page.dialog()!.parentElement!.click());
  expect(onClose).toHaveBeenCalledTimes(2);
  if (width === 1440) return expect(page.button(words.close)).toBeUndefined();
  await page.press(words.close);
  expect(onClose).toHaveBeenCalledTimes(3);
});
