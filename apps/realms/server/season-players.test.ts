import type { User } from "better-auth";
import { afterAll, beforeAll, expect, it } from "vitest";

import { SEASON_ONE_PLAYERS_PATH, SEASON_ZERO_PLAYER_PATH, type SeasonOnePlayers } from "@realms-world/identity";
import { accountDeletion } from "./account-deletion";
import {
  buildWorkerBundle,
  migrationStatements,
  newStorage,
  OPERATOR_TOKEN,
  ORIGIN,
  startWorker,
  vapidKeys,
} from "./workerd-harness";

type Worker = Awaited<ReturnType<typeof startWorker>>;
type Player = Awaited<ReturnType<Worker["signInWithEmailCode"]>>;

let worker: Worker, named: Player, unnamed: Player, newcomer: Player;

beforeAll(async () => {
  worker = await startWorker({
    bundle: buildWorkerBundle(),
    storage: newStorage(),
    vapid: await vapidKeys(),
    outbound: () => new Response(null, { status: 599 }),
  });
  await worker.db.batch(migrationStatements().map((statement) => worker.db.prepare(statement)));
  named = await worker.signInWithEmailCode("named@realms.test");
  unnamed = await worker.signInWithEmailCode("unnamed@realms.test");
  newcomer = await worker.signInWithEmailCode("newcomer@realms.test");
  await rename(named, "Ser Galen");
  await rename(newcomer, "Newcomer");
});
afterAll(() => worker.dispose());

const rename = ({ cookie }: Player, name: string) =>
  worker.mf.dispatchFetch(`${ORIGIN}/api/auth/update-user`, {
    method: "POST",
    headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({ name }),
  });

const keep = (players: unknown, token = OPERATOR_TOKEN, season = "one") =>
  worker.mf.dispatchFetch(`${ORIGIN}/api/operator/season-${season}-players`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ players }),
  });

const read = async (cookie = "") => {
  const answer = await worker.mf.dispatchFetch(`${ORIGIN}${SEASON_ONE_PLAYERS_PATH}`, { headers: { cookie } });
  expect(answer.status).toBe(200);
  return answer.text();
};
const players = async (cookie?: string) => JSON.parse(await read(cookie)) as SeasonOnePlayers;

it("keeps Season 1's players once, names those who chose a name, and tells a caller their own row alone", async () => {
  const rows = [
    [1, named.realmsId],
    [2, unnamed.realmsId],
  ];
  expect((await keep(rows, "wrong")).status).toBe(401);
  expect(await players()).toEqual({ profiles: {}, own: null });
  for (const answer of [await keep(rows), await keep(rows)]) expect(await answer.json()).toEqual({ held: 2 });

  const profiles = { 1: { name: "Ser Galen", portrait: null } };
  expect(await players()).toEqual({ profiles, own: null });
  expect(await players(named.cookie)).toEqual({ profiles, own: 1 });
  expect(await players(unnamed.cookie)).toEqual({ profiles, own: 2 });
  expect(await players(newcomer.cookie)).toEqual({ profiles, own: null });
  expect(await read(named.cookie)).not.toContain("0x");

  await rename(named, "Galen the Old");
  expect((await players()).profiles[1]!.name).toBe("Galen the Old");
});

it("forgets the row of a deleted account, and a second fill does not bring it back", async () => {
  const user = await worker.db.prepare('SELECT * FROM "user" WHERE "realmsId" = ?').bind(named.realmsId).first<User>();
  await worker.db.batch(accountDeletion(worker.db, user!, named.realmsId, Date.now()));
  expect((await players()).profiles).toEqual({});
  expect(await (await keep([[1, named.realmsId]])).json()).toEqual({ held: 1 });
});

it("refuses a list that is not rows with a Realms id", async () => {
  for (const wrong of [[], [[0, "0x1"]], [[1, "name"]], [[1]], "all"]) expect((await keep(wrong)).status).toBe(400);
});

it("tells a caller their own Season 0 row alone, and forgets it with their account", async () => {
  const own = async ({ cookie }: Partial<Player> = {}) => {
    const answer = await worker.mf.dispatchFetch(`${ORIGIN}${SEASON_ZERO_PLAYER_PATH}`, {
      headers: { cookie: cookie ?? "" },
    });
    expect(answer.status).toBe(200);
    return answer.json();
  };
  const rows = [
    [4, unnamed.realmsId],
    [9, newcomer.realmsId],
  ];
  expect((await keep(rows, "wrong", "zero")).status).toBe(401);
  for (const answer of [await keep(rows, OPERATOR_TOKEN, "zero"), await keep(rows, OPERATOR_TOKEN, "zero")])
    expect(await answer.json()).toEqual({ held: 2 });
  expect([await own(), await own(unnamed), await own(newcomer)]).toEqual([{ own: null }, { own: 4 }, { own: 9 }]);
  const user = await worker.db
    .prepare('SELECT * FROM "user" WHERE "realmsId" = ?')
    .bind(newcomer.realmsId)
    .first<User>();
  await worker.db.batch(accountDeletion(worker.db, user!, newcomer.realmsId, Date.now()));
  expect(await (await keep(rows, OPERATOR_TOKEN, "zero")).json()).toEqual({ held: 1 });
});
