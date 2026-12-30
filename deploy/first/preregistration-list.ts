import { mailboxOf } from "../../apps/realms/server/mailbox";
import { PREREGISTRATION_TICKETS } from "../../config/source/frontier/preregistration";
import { FRONTIER_SEASON } from "../../config/source/frontier/season";
import type { AnnouncedPhase } from "../../apps/launch-service/src/calendar";
import type { HeraldGameDirectoryEntry } from "../../packages/core/src/sync/herald-http-types";
import { readHerald } from "../../packages/core/src/sync/herald-routes";
import { dayAtIndex } from "../../packages/core/src/utils/days";
import { StructureType } from "../../packages/types/src/constants/structure-type";
import { accountAddress, d1, identityTarget, type IdentityTarget, type Row } from "./identity-database";
import {
  countTickets,
  listText,
  numberedTickets,
  proposedEntries,
  readList,
  ticketsText,
  type Account,
  type CountedEntry,
} from "./preregistration-tickets";

const USAGE =
  "usage: pnpm preregistration list | tickets, each with --env <dev|production> --private <private directory>";
const LIST = "preregistration-list.csv";
const TICKETS = "preregistration-tickets.csv";

export interface PlayerRows {
  users: readonly Row[];
  addresses: readonly Row[];
  picks: readonly Row[];
  joins: readonly Row[];
  browsers: readonly Row[];
  devices: readonly Row[];
}

export interface Registration {
  season: number;
  from: number;
  until: number;
}

const DAY_MS = 86_400_000;

export const registrationOf = ({ season, announcedAt, startsAt }: AnnouncedPhase): Registration => ({
  season,
  from: Math.floor(Date.parse(announcedAt) / DAY_MS) * DAY_MS,
  until: Date.parse(startsAt),
});

type Query = (statement: string) => Row[];
type ReadRows = (model: string) => Promise<Row[]>;

export const readPlayers = (query: Query, { season, from, until }: Registration): PlayerRows => ({
  users: query(`SELECT "realmsId", "name", "email", "createdAt" FROM "user" WHERE "realmsId" IS NOT NULL`),
  addresses: query(`SELECT "address", "realmsId" FROM "realms_accounts"`),
  picks: query(
    `SELECT "owner", "chosen_at" FROM "order_intents" WHERE "season" = ${season} AND "chosen_at" < ${until}`,
  ),
  joins: query(
    `SELECT j."friend", l."sharer" FROM "share_joins" j JOIN "share_links" l ON l."code" = j."code" WHERE l."sharer" <> j."friend" AND j."joined_at" >= ${from / 1_000}`,
  ),
  browsers: query(`SELECT "realmsId", "browser" AS "sign" FROM "account_browsers"`),
  devices: query(
    `SELECT "realmsId", "deviceKey" AS "sign" FROM "device_sessions" UNION SELECT "realmsId", "deviceKey" FROM "revoked_devices"`,
  ),
});

export function firstDaysEnd({ expedition, clock }: Pick<HeraldGameDirectoryEntry, "expedition" | "clock">): number {
  if (!expedition) throw new Error("The season has no days");
  const calendar = {
    seed: BigInt(expedition.seed),
    dayUnitSeconds: expedition.day_unit_seconds,
    startMainAt: clock.start_main_at,
    endAt: clock.end_at,
    scheduledEndAt: clock.scheduled_end_at,
  };
  return dayAtIndex(calendar, PREREGISTRATION_TICKETS.questDays - 1).end;
}

export async function questDaysByOwner(rowsOf: ReadRows): Promise<Map<string, number>> {
  const [quests, structures] = await Promise.all([rowsOf("QuestProgress"), rowsOf("Structure")]);
  const ownerOf = new Map(
    structures
      .filter(({ base }) => Number((base as Row).category) === StructureType.Realm)
      .map(({ entity_id, owner }) => [BigInt(String(entity_id)), accountAddress(owner)]),
  );
  const daysOf = new Map<string, Set<number>>();
  for (const { home, day, completed_level } of quests) {
    const owner = ownerOf.get(BigInt(String(home)));
    if (!owner || Number(completed_level) === 0 || Number(day) >= PREREGISTRATION_TICKETS.questDays) continue;
    daysOf.set(owner, (daysOf.get(owner) ?? new Set()).add(Number(day)));
  }
  return new Map([...daysOf].map(([owner, days]) => [owner, days.size]));
}

export function accountsOf(players: PlayerRows, questDays: ReadonlyMap<string, number>): Account[] {
  const addresses = valuesBy(players.addresses, "realmsId", "address");
  const browsers = valuesBy(players.browsers, "realmsId", "sign");
  const devices = valuesBy(players.devices, "realmsId", "sign");
  const picks = new Map(players.picks.map(({ owner, chosen_at }) => [String(owner), Number(chosen_at)]));
  const sharers = new Map(players.joins.map(({ friend, sharer }) => [String(friend), String(sharer)]));
  return players.users.map((user) => {
    const id = String(user.realmsId);
    const owned = [id, ...(addresses.get(id) ?? [])].map(accountAddress);
    return {
      id,
      name: String(user.name),
      signedUpAt: timeOf(user.createdAt),
      preregisteredAt: picks.get(id) ?? null,
      questDays: Math.max(0, ...owned.map((address) => questDays.get(address) ?? 0)),
      invitedBy: sharers.get(id) ?? null,
      mailbox: mailboxOf(String(user.email)),
      browsers: browsers.get(id) ?? [],
      devices: devices.get(id) ?? [],
    };
  });
}

const valuesBy = (rows: readonly Row[], key: string, value: string) => {
  const values = new Map<string, string[]>();
  for (const row of rows) values.set(String(row[key]), [...(values.get(String(row[key])) ?? []), String(row[value])]);
  return values;
};

const timeOf = (value: unknown) => {
  const at = new Date(value as string | number).getTime();
  if (!Number.isFinite(at)) throw new Error("An account has no sign-up time");
  return at;
};

export async function allRows(
  herald: string,
  id: number,
  model: string,
  network: typeof fetch = fetch,
): Promise<Row[]> {
  const rows: Row[] = [];
  let after: string | null = null;
  do {
    const read: Record<string, string | number> = { id, model, ...(after === null ? {} : { after }) };
    const page = (await readHerald(herald, "query", read as { id: number }, { network })) as {
      rows: { value: Row }[];
      next: string | null;
    };
    rows.push(...page.rows.map(({ value }) => value));
    after = page.next;
  } while (after !== null);
  return rows;
}

async function announcedRegistration(target: IdentityTarget): Promise<Registration> {
  const response = await fetch(`${target.app}/api/factory/calendar`, {
    redirect: "error",
    headers: { "User-Agent": "realms-deployment/1" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`The calendar answered ${response.status}`);
  const { phases } = (await response.json()) as { phases: AnnouncedPhase[] };
  const phase = phases.find(({ season }) => season === FRONTIER_SEASON);
  if (!phase) throw new Error(`The calendar no longer holds Season ${FRONTIER_SEASON}`);
  return registrationOf(phase);
}

async function listedHerald(target: IdentityTarget): Promise<string> {
  const response = await fetch(`${target.app}/api/directory`, {
    redirect: "error",
    headers: { "User-Agent": "realms-deployment/1" },
    signal: AbortSignal.timeout(10_000),
  });
  const { shard } = (await response.json()) as { shard?: { url?: string } | null };
  if (!response.ok || !shard?.url) throw new Error("The directory lists no chain");
  return shard.url;
}

async function writeList(target: IdentityTarget) {
  if (target.store.readText(LIST) !== undefined)
    throw new Error(`${LIST} is there already and may hold your edits; move it away to make a new one`);
  const herald = await listedHerald(target);
  const { games } = await readHerald(herald, "directory", {});
  const game = games.find(({ mode, season_number }) => mode === "frontier" && season_number === FRONTIER_SEASON);
  if (!game) throw new Error(`The listed chain has no Season ${FRONTIER_SEASON}`);
  const end = firstDaysEnd(game);
  if (Date.now() < end * 1_000)
    throw new Error(
      `Day ${PREREGISTRATION_TICKETS.questDays} ends ${new Date(end * 1_000).toISOString()}; the list is made after it`,
    );
  const questDays = await questDaysByOwner((model) => allRows(herald, game.game_id, model));
  const entries = countTickets(
    proposedEntries(
      accountsOf(
        readPlayers((statement) => d1(target, statement), await announcedRegistration(target)),
        questDays,
      ),
    ),
  );
  target.store.writeText(LIST, listText(entries));
  report(target, LIST, entries);
}

function writeTickets(target: IdentityTarget) {
  const list = target.store.readText(LIST);
  if (list === undefined) throw new Error(`${LIST} is missing: make the list first`);
  const entries = countTickets(readList(list));
  target.store.writeText(TICKETS, ticketsText(numberedTickets(entries)));
  report(target, TICKETS, entries);
}

const report = (target: IdentityTarget, file: string, entries: readonly CountedEntry[]) =>
  console.log(
    JSON.stringify({
      wrote: `${target.store.directory}/${file}`,
      season: FRONTIER_SEASON,
      accounts: entries.length,
      eligible: entries.filter(({ keep }) => keep).length,
      tickets: entries.reduce((sum, { tickets }) => sum + tickets, 0),
    }),
  );

if (import.meta.main) {
  const args = process.argv.slice(2);
  const valueOf = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const directory = valueOf("--private");
  if (!directory || !["list", "tickets"].includes(args[0] ?? "")) throw new Error(USAGE);
  const target = identityTarget(valueOf("--env"), directory, true);
  if (args[0] === "list") await writeList(target);
  else writeTickets(target);
}
