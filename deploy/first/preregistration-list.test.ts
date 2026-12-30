import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { bagLengths } from "../../packages/core/src/utils/days";
import { StructureType } from "../../packages/types/src/constants/structure-type";
import {
  accountsOf,
  allRows,
  firstDaysEnd,
  questDaysByOwner,
  readPlayers,
  registrationOf,
} from "./preregistration-list";
import {
  countTickets,
  listText,
  numberedTickets,
  proposedEntries,
  readList,
  ticketsText,
  type Account,
} from "./preregistration-tickets";
import { root } from "./settings";

const account = (id: string, changes: Partial<Account> = {}): Account => ({
  id,
  name: `Player ${id}`,
  signedUpAt: Number(id) * 60_000,
  preregisteredAt: 1,
  questDays: 3,
  invitedBy: null,
  mailbox: `${id}@mail.test`,
  browsers: [],
  devices: [],
  ...changes,
});

const kept = (accounts: readonly Account[]) =>
  countTickets(proposedEntries(accounts)).map(({ id, keep, tickets, group, signs }) => ({
    id,
    keep,
    tickets,
    group,
    signs,
  }));

test("a pre-registration and three of the first four quests earn a ticket, neither alone does", () => {
  expect(
    kept([
      account("0x1", { questDays: 2 }),
      account("0x2"),
      account("0x3", { questDays: 4 }),
      account("0x4", { questDays: 4, preregisteredAt: null }),
    ]),
  ).toEqual([
    { id: "0x2", keep: true, tickets: 1, group: "", signs: "" },
    { id: "0x3", keep: true, tickets: 1, group: "", signs: "" },
  ]);
});

test("a friend who earned a ticket adds one, up to ten, and one who did not adds none", () => {
  const friends = Array.from({ length: 12 }, (_, index) =>
    account(`0x${(index + 16).toString(16)}`, { invitedBy: "0x1" }),
  );
  const idle = account("0x40", { invitedBy: "0x2", questDays: 2 });
  const unregistered = account("0x41", { invitedBy: "0x2", preregisteredAt: null });
  const counted = countTickets(proposedEntries([account("0x1"), account("0x2"), ...friends, idle, unregistered]));
  expect(counted.slice(0, 2).map(({ id, friends, tickets }) => [id, friends, tickets])).toEqual([
    ["0x1", 12, 11],
    ["0x2", 0, 1],
  ]);
});

test("accounts of one person stand together, the first signed up kept, and an account joins two pairs into one", () => {
  const accounts = [
    account("0x5", { devices: ["d1"] }),
    account("0x4", { browsers: ["b1"], devices: ["d1"], invitedBy: "0x3" }),
    account("0x3", { browsers: ["b1"] }),
    account("0x7", { mailbox: "0x1@mail.test" }),
    account("0x1"),
    account("0x2"),
  ];
  expect(kept(accounts)).toEqual([
    { id: "0x1", keep: true, tickets: 1, group: "1", signs: "mailbox" },
    { id: "0x7", keep: false, tickets: 0, group: "1", signs: "mailbox" },
    { id: "0x3", keep: true, tickets: 1, group: "2", signs: "browser + device" },
    { id: "0x4", keep: false, tickets: 0, group: "2", signs: "browser + device" },
    { id: "0x5", keep: false, tickets: 0, group: "2", signs: "browser + device" },
    { id: "0x2", keep: true, tickets: 1, group: "", signs: "" },
  ]);
});

test("the list edited by hand counts again: a removed friend takes their ticket away, in either spreadsheet dialect", () => {
  const list = listText(
    countTickets(proposedEntries([account("0x1", { name: '=1+1 "A", b;\nc' }), account("0x2", { invitedBy: "0x1" })])),
  );
  expect(readList(list).map(({ name }) => name)).toEqual(['\'=1+1 "A", b;\nc', "Player 0x2"]);
  expect(ticketsText(numberedTickets(countTickets(readList(list.replace('"\'=1+1 ""A"", b;\nc"', "Ana")))))).toBe(
    "Ticket,Player,Account\r\n1,Ana,0x1\r\n2,Ana,0x1\r\n3,Player 0x2,0x2\r\n",
  );
  const edited = list
    .replace('"\'=1+1 ""A"", b;\nc"', "Ana")
    .replaceAll(",", ";")
    .replaceAll("\r\n", "\n")
    .replace("yes;Player 0x2", "NO;Player 0x2");
  expect(numberedTickets(countTickets(readList(`\uFEFF${edited}`)))).toEqual([{ number: 1, name: "Ana", id: "0x1" }]);
});

test("a list damaged by hand is refused with its line", () => {
  const list = listText(countTickets(proposedEntries([account("0x1"), account("0x2")])));
  expect(() => readList(list.replace("yes,Player 0x2", "maybe,Player 0x2"))).toThrow("Line 3: Keep is yes or no");
  expect(() => readList(list.replace("0x2,0x2", "0x2,2.0E+00"))).toThrow('Line 3: "2.0E+00" is not an account');
  expect(() => readList(list.replace("0x2,0x2", "0x2,0x1"))).toThrow("The list names an account twice");
  expect(() => readList(list.replace("Keep", "Kept"))).toThrow("The list has no column Keep");
});

const identityDatabase = () => {
  const database = new Database(":memory:");
  const migrations = join(root, "apps/realms/migrations");
  for (const file of readdirSync(migrations)
    .filter((name) => name.endsWith(".sql"))
    .toSorted())
    database.run(readFileSync(join(migrations, file), "utf8"));
  return database;
};

test("players are read from the identity database's own tables, with the picks and joins of the pre-registration alone", () => {
  const registration = registrationOf({
    phase: "frontier",
    season: 2,
    announcedAt: "2026-12-02T09:30:00.000Z",
    startsAt: "2027-01-07T12:00:00.000Z",
    endsAt: "2027-02-07T12:00:00.000Z",
  });
  expect(registration).toEqual({
    season: 2,
    from: Date.parse("2026-12-02T00:00:00Z"),
    until: Date.parse("2027-01-07T12:00:00Z"),
  });
  const database = identityDatabase();
  const user = database.prepare(
    `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId") VALUES (?1, ?2, ?3, 1, ?4, ?4, ?5)`,
  );
  user.run("u1", "Ana", "a.na+x@gmail.com", "2026-12-01T10:00:00.000Z", "0xa1");
  user.run("u2", "Bo", "ana@googlemail.com", "2026-12-02T10:00:00.000Z", "0xb2");
  user.run("u3", "Late", "late@mail.test", "2026-12-03T10:00:00.000Z", "0xc3");
  user.run("u4", "Early", "early@mail.test", "2026-11-01T10:00:00.000Z", "0xd4");
  database.run(`INSERT INTO "realms_accounts" ("address", "realmsId") VALUES ('0x0e5', '0xb2')`);
  database.run(
    `INSERT INTO "order_intents" ("owner", "order", "chosen_at", "season") VALUES ('0xa1', 1, 50, 1), ('0xb2', 1, ${registration.until - 1}, 2), ('0xc3', 1, ${registration.until}, 2)`,
  );
  database.run(
    `INSERT INTO "share_links" ("code", "sharer", "kind", "chain_id", "game_id", "moment", "created_at") VALUES ('CODE', '0xa1', 'aspect', '', 0, 0, 1)`,
  );
  database.run(
    `INSERT INTO "share_joins" ("friend", "code", "joined_at") VALUES ('0xb2', 'CODE', ${registration.from / 1_000}), ('0xd4', 'CODE', ${registration.from / 1_000 - 1})`,
  );
  database.run(`INSERT INTO "account_browsers" ("realmsId", "browser") VALUES ('0xb2', 'br')`);
  database.run(`INSERT INTO "revoked_devices" ("realmsId", "deviceKey", "revokedAt") VALUES ('0xa1', '0xd', 3)`);
  const rows = readPlayers((statement) => database.query(statement).all() as Record<string, unknown>[], registration);
  const accounts = accountsOf(rows, new Map([["0xe5", 3]]));
  expect(accounts.slice(2).map(({ id, preregisteredAt, invitedBy }) => [id, preregisteredAt, invitedBy])).toEqual([
    ["0xc3", null, null],
    ["0xd4", null, null],
  ]);
  expect(accounts.slice(0, 2)).toEqual([
    {
      id: "0xa1",
      name: "Ana",
      signedUpAt: Date.parse("2026-12-01T10:00:00Z"),
      preregisteredAt: null,
      questDays: 0,
      invitedBy: null,
      mailbox: "ana@gmail.com",
      browsers: [],
      devices: ["0xd"],
    },
    {
      id: "0xb2",
      name: "Bo",
      signedUpAt: Date.parse("2026-12-02T10:00:00Z"),
      preregisteredAt: registration.until - 1,
      questDays: 3,
      invitedBy: "0xa1",
      mailbox: "ana@gmail.com",
      browsers: ["br"],
      devices: [],
    },
  ]);
});

test("a finished quest counts once a day, of the first four days, for the Realm's owner", async () => {
  const quest = (home: number, day: number, completed_level: number) => ({ home, day, completed_level });
  const rows: Record<string, Record<string, unknown>[]> = {
    Structure: [
      { entity_id: 7, owner: "0x0aa", base: { category: StructureType.Realm } },
      { entity_id: 8, owner: "0xbb", base: { category: StructureType.Village } },
    ],
    QuestProgress: [quest(7, 0, 1), quest(7, 1, 2), quest(7, 2, 0), quest(7, 3, 1), quest(7, 4, 1), quest(8, 0, 1)],
  };
  expect(await questDaysByOwner(async (model) => rows[model]!)).toEqual(new Map([["0xaa", 3]]));
});

test("every page of a model is read, each from where the last one ended", async () => {
  const asked: string[] = [];
  const pages = [
    { rows: [{ value: { day: 0 } }], next: "2:7" },
    { rows: [{ value: { day: 1 } }], next: null },
  ];
  const network = (async (url: string) => {
    asked.push(url);
    return Response.json(pages[asked.length - 1]);
  }) as unknown as typeof fetch;
  expect(await allRows("https://herald.test", 3, "QuestProgress", network)).toEqual([{ day: 0 }, { day: 1 }]);
  expect(asked).toEqual([
    "https://herald.test/games/3/query?model=QuestProgress",
    "https://herald.test/games/3/query?model=QuestProgress&after=2%3A7",
  ]);
});

test("the first four days end where the season's own calendar ends its fourth", () => {
  const unit = 21_600;
  const clock = {
    start_settling_at: 0,
    start_main_at: 1_000_000,
    end_at: 1_000_000 + 40 * unit,
    scheduled_end_at: 1_000_000 + 40 * unit,
  };
  const units = bagLengths(7n, 0)
    .slice(0, 4)
    .reduce((sum, length) => sum + length, 0);
  expect(firstDaysEnd({ clock, expedition: { day_unit_seconds: unit, seed: "7" } })).toBe(
    clock.start_main_at + units * unit,
  );
});
