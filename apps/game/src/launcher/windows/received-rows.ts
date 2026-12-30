import type { AccountHistory } from "@realms-world/identity";

import type { DirectoryGame } from "@/shell/herald";
import { type CreditRow, creditRowsOf, fragmentsFace } from "@/shell/profile/account-history-rows";
import { words } from "@/ui/design-system/kit/words";

export interface ReceivedPart {
  key: string;
  at: number;
  title: string;
  detail?: string;
}

export interface ReceivedRow {
  key: string;
  at: number;
  icon: CreditRow["icon"];
  title: string;
  why: string;
  parts: readonly ReceivedPart[];
}

interface FriendGift extends CreditRow {
  friend: string;
}

type Several<Row> = [Row, Row, ...Row[]];

export const receivedRowsOf = (history: AccountHistory, games: readonly DirectoryGame[]): ReceivedRow[] =>
  [
    ...grouped(creditRowsOf(history, games), likenessOf, alikeRow),
    ...grouped(friendGiftsOf(history), () => "friends", friendsRow),
    ...inviterGiftsOf(history).map(rowAlone),
  ].toSorted((left, right) => right.at - left.at);

const grouped = <Row extends CreditRow>(
  rows: readonly Row[],
  likeness: (row: Row) => string,
  rowOfSeveral: (key: string, rows: Several<Row>) => ReceivedRow,
): ReceivedRow[] =>
  [...Map.groupBy(rows, likeness)].map(([key, alike]) => {
    const newestFirst = alike.toSorted((left, right) => right.at - left.at);
    return isSeveral(newestFirst) ? rowOfSeveral(key, newestFirst) : rowAlone(newestFirst[0]!);
  });

const isSeveral = <Row>(rows: Row[]): rows is Several<Row> => rows.length > 1;

const likenessOf = ({ icon, title, detail, fragments }: CreditRow): string =>
  [icon, fragments === null ? title : "", detail].join("|");

const rowAlone = ({ key, at, icon, title, detail }: CreditRow): ReceivedRow => ({
  key,
  at,
  icon,
  title,
  why: detail,
  parts: [],
});

const alikeRow = (key: string, rows: Several<CreditRow>): ReceivedRow => ({
  key,
  at: rows[0].at,
  icon: rows[0].icon,
  title:
    rows[0].fragments === null ? words.inbox.times(rows[0].title, rows.length) : fragmentsFace(fragmentsIn(rows)).title,
  why: words.inbox.several(rows.length, rows[0].detail),
  parts: rows.map(({ key: part, at, title }) => ({ key: part, at, title })),
});

const friendsRow = (key: string, gifts: Several<FriendGift>): ReceivedRow => ({
  key,
  at: gifts[0].at,
  ...fragmentsFace(fragmentsIn(gifts)),
  why: words.gifts.friendsReached(gifts.length),
  parts: gifts.map(({ key: part, at, title, friend }) => ({ key: part, at, title: friend, detail: title })),
});

const fragmentsIn = (rows: readonly CreditRow[]): number =>
  rows.reduce((sum, { fragments }) => sum + (fragments ?? 0), 0);

const friendGiftsOf = ({ gifts }: AccountHistory): FriendGift[] =>
  gifts.flatMap(({ credit, reason, fragments }) =>
    reason?.kind === "friend" && fragments
      ? [
          {
            key: credit,
            at: fragments.sentAt,
            ...fragmentsFace(fragments.amount),
            detail: words.gifts.friendReached(reason.friend),
            friend: reason.friend ?? words.referrals.unnamed,
          },
        ]
      : [],
  );

const inviterGiftsOf = ({ gifts }: AccountHistory): CreditRow[] =>
  gifts.flatMap(({ credit, reason, fragments }) =>
    reason?.kind === "inviter" && fragments
      ? [
          {
            key: credit,
            at: fragments.sentAt,
            ...fragmentsFace(fragments.amount),
            detail: words.gifts.inviteeReached,
          },
        ]
      : [],
  );
