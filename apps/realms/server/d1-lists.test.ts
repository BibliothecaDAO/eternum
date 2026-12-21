import { Effect } from "effect";
import { expect, it } from "vitest";

import { NotificationPreferenceStore } from "./notification-preference-store";
import { PushSubscriptionStore } from "./push-subscription-store";
import { realmsIdsOfAccounts } from "./realms-accounts";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { migrationStatements } from "./workerd-harness";

const MEMBERS = 250;
const accountOf = (index: number) => `0x${(0x1000 + index).toString(16)}`;
const realmsIdOf = (index: number) => `0xa${(0x1000 + index).toString(16)}`;

const aspectOfMembers = async () => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  const members = Array.from({ length: MEMBERS }, (_, index) => index);
  await db.batch(
    members.flatMap((index) => [
      db
        .prepare(
          `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
           VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?1)`,
        )
        .bind(realmsIdOf(index)),
      db
        .prepare('INSERT INTO "realms_accounts" ("address", "realmsId") VALUES (?, ?)')
        .bind(accountOf(index), realmsIdOf(index)),
      db
        .prepare('INSERT INTO "notification_preferences" ("owner", "choices", "revision") VALUES (?, ?, 1)')
        .bind(realmsIdOf(index), JSON.stringify({ "guard-attacked": index % 2 === 0 })),
      db
        .prepare(
          `INSERT INTO "notification_push_subscriptions"
           ("id", "owner", "endpoint", "p256dh", "auth", "revocationHash", "gameAlertsEnabledAt", "createdAt")
           VALUES (?1, ?2, 'https://push.test/' || ?1, 'p', 'a', ?1, 1, 1)`,
        )
        .bind(`device-${index}`, realmsIdOf(index)),
    ]),
  );
  return { db, accounts: members.map(accountOf), owners: members.map(realmsIdOf) };
};

it("reads every member of an Aspect past the parameters one D1 statement binds", async () => {
  const { db, accounts, owners } = await aspectOfMembers();

  const realmsIds = await realmsIdsOfAccounts(db, accounts);
  const { choices, devices } = await Effect.runPromise(
    Effect.gen(function* () {
      return {
        choices: yield* (yield* NotificationPreferenceStore).choices(owners),
        devices: yield* (yield* PushSubscriptionStore).gameAlertDevices(owners),
      };
    }).pipe(Effect.provide(NotificationPreferenceStore.layer(db)), Effect.provide(PushSubscriptionStore.layer(db))),
  );

  expect([...realmsIds.values()].sort()).toEqual([...owners].sort());
  expect(choices.get(realmsIdOf(MEMBERS - 1))).toEqual({ "guard-attacked": false });
  expect(choices.get(realmsIdOf(MEMBERS - 2))).toEqual({ "guard-attacked": true });
  expect(devices.map((device) => device.owner).sort()).toEqual([...owners].sort());
});
