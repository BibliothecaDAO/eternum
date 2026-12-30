import { PREREGISTRATION_TICKETS } from "../../config/source/frontier/preregistration";

export interface Account {
  id: string;
  name: string;
  signedUpAt: number;
  preregisteredAt: number | null;
  questDays: number;
  invitedBy: string | null;
  mailbox: string;
  browsers: readonly string[];
  devices: readonly string[];
}

export interface Entry {
  keep: boolean;
  id: string;
  name: string;
  signedUp: string;
  preregistered: string;
  quests: number;
  invitedBy: string;
  group: string;
  signs: string;
}

export interface CountedEntry extends Entry {
  friends: number;
  tickets: number;
}

interface Ticket {
  number: number;
  id: string;
  name: string;
}

export function proposedEntries(accounts: readonly Account[]): Entry[] {
  const eligible = accounts
    .filter(
      ({ preregisteredAt, questDays }) => preregisteredAt !== null && questDays >= PREREGISTRATION_TICKETS.questsNeeded,
    )
    .toSorted((a, b) => a.signedUpAt - b.signedUpAt || (a.id < b.id ? -1 : 1));
  const { alone, together } = personsAmong(eligible);
  return [
    ...together.flatMap((group, index) =>
      group.members.map((account, place) => entryOf(account, place === 0, `${index + 1}`, group.signs.join(" + "))),
    ),
    ...alone.map((account) => entryOf(account, true, "", "")),
  ];
}

export function countTickets(entries: readonly Entry[]): CountedEntry[] {
  const friendsOf = new Map<string, number>();
  for (const { keep, invitedBy } of entries)
    if (keep && invitedBy) friendsOf.set(invitedBy, (friendsOf.get(invitedBy) ?? 0) + 1);
  return entries.map((entry) => {
    const friends = friendsOf.get(entry.id) ?? 0;
    return {
      ...entry,
      friends,
      tickets: entry.keep ? PREREGISTRATION_TICKETS.own + Math.min(friends, PREREGISTRATION_TICKETS.mostForFriends) : 0,
    };
  });
}

export const numberedTickets = (entries: readonly CountedEntry[]): Ticket[] =>
  entries
    .flatMap(({ id, name, tickets }) => Array.from({ length: tickets }, () => ({ id, name })))
    .map((holder, index) => ({ number: index + 1, ...holder }));

const COLUMNS = [
  "Keep",
  "Player",
  "Account",
  "Signed up",
  "Pre-registered",
  `Quests of ${PREREGISTRATION_TICKETS.questDays}`,
  "Invited by",
  "Friends",
  "Tickets",
  "Group",
  "Same",
] as const;

export const listText = (entries: readonly CountedEntry[]) =>
  csv([
    COLUMNS,
    ...entries.map((entry) => [
      entry.keep ? "yes" : "no",
      entry.name,
      entry.id,
      entry.signedUp,
      entry.preregistered,
      entry.quests,
      entry.invitedBy,
      entry.friends,
      entry.tickets,
      entry.group,
      entry.signs,
    ]),
  ]);

export const ticketsText = (tickets: readonly Ticket[]) =>
  csv([["Ticket", "Player", "Account"], ...tickets.map(({ number, name, id }) => [number, name, id])]);

export function readList(text: string): Entry[] {
  const [header = [], ...rows] = cellsOf(text.replace(/^\uFEFF/, ""));
  const missing = COLUMNS.filter((column) => !header.includes(column));
  if (missing.length) throw new Error(`The list has no column ${missing.join(", ")}`);
  const entries = rows.map((row, index) => {
    const cell = (column: (typeof COLUMNS)[number]) => row[header.indexOf(column)] ?? "";
    return {
      keep: keepOf(cell("Keep"), index + 2),
      id: accountIdOf(cell("Account"), index + 2),
      name: cell("Player"),
      signedUp: cell("Signed up"),
      preregistered: cell("Pre-registered"),
      quests: Number(cell(`Quests of ${PREREGISTRATION_TICKETS.questDays}`)),
      invitedBy: cell("Invited by") && accountIdOf(cell("Invited by"), index + 2),
      group: cell("Group"),
      signs: cell("Same"),
    };
  });
  if (new Set(entries.map(({ id }) => id)).size !== entries.length) throw new Error("The list names an account twice");
  return entries;
}

function personsAmong(accounts: readonly Account[]) {
  const signs = [
    { name: "mailbox", of: ({ mailbox }: Account) => [mailbox] },
    { name: "browser", of: ({ browsers }: Account) => browsers },
    { name: "device", of: ({ devices }: Account) => devices },
  ];
  const groupOf = new Map(accounts.map((account) => [account, { members: [account], signs: new Set<string>() }]));
  for (const { name, of } of signs) {
    const holders = new Map<string, Account[]>();
    for (const account of accounts)
      for (const sign of new Set(of(account))) holders.set(sign, [...(holders.get(sign) ?? []), account]);
    for (const [first, ...others] of holders.values())
      for (const other of others) {
        const kept = groupOf.get(first!)!;
        const joined = groupOf.get(other)!;
        kept.signs.add(name);
        if (kept === joined) continue;
        for (const sign of joined.signs) kept.signs.add(sign);
        for (const member of joined.members) {
          kept.members.push(member);
          groupOf.set(member, kept);
        }
      }
  }
  const place = new Map(accounts.map((account, index) => [account, index]));
  const groups = [...new Set(groupOf.values())].map(({ members, signs: shared }) => ({
    members: members.toSorted((a, b) => place.get(a)! - place.get(b)!),
    signs: signs.map(({ name }) => name).filter((name) => shared.has(name)),
  }));
  return {
    alone: groups.filter(({ members }) => members.length === 1).map(({ members }) => members[0]!),
    together: groups.filter(({ members }) => members.length > 1),
  };
}

const entryOf = (account: Account, keep: boolean, group: string, signs: string): Entry => ({
  keep,
  id: account.id,
  name: account.name,
  signedUp: timeText(account.signedUpAt),
  preregistered: account.preregisteredAt === null ? "" : timeText(account.preregisteredAt),
  quests: account.questDays,
  invitedBy: account.invitedBy ?? "",
  group,
  signs,
});

const timeText = (at: number) => new Date(at).toISOString().slice(0, 16).replace("T", " ");

const keepOf = (text: string, line: number) => {
  const answer = text.trim().toLowerCase();
  if (answer !== "yes" && answer !== "no") throw new Error(`Line ${line}: Keep is yes or no`);
  return answer === "yes";
};

const accountIdOf = (text: string, line: number) => {
  if (!/^0x[0-9a-f]+$/.test(text)) throw new Error(`Line ${line}: "${text}" is not an account`);
  return text;
};

const csv = (rows: readonly (readonly (string | number)[])[]) =>
  rows.map((row) => `${row.map((value) => cellText(String(value))).join(",")}\r\n`).join("");

const cellText = (value: string) => {
  const plain = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",;\r\n]/.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain;
};

function cellsOf(text: string): string[][] {
  const delimiter = text.slice(0, text.search(/[\r\n]|$/)).includes(";") ? ";" : ",";
  const cell = new RegExp(`(?:"((?:[^"]|"")*)"|([^"${delimiter}\\r\\n]*))(${delimiter}|\\r?\\n|$)`, "y");
  const rows: string[][] = [[]];
  while (cell.lastIndex < text.length) {
    const start = cell.lastIndex;
    const found = cell.exec(text);
    if (!found) throw new Error(`The list is not readable after character ${start}`);
    rows.at(-1)!.push(found[1]?.replaceAll('""', '"') ?? found[2] ?? "");
    if (found[3] !== delimiter) rows.push([]);
  }
  return rows.filter((row) => row.some((value) => value !== ""));
}
