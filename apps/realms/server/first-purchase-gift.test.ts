import { expect, it } from "vitest";

import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { recordExternalPurchase } from "./external-purchases";
import { deliverFirstPurchaseGifts } from "./first-purchase-gift";
import type { FirstPurchaseGift } from "./fragment-credit";
import { deliverFragmentCredits, type PaymentOutcome } from "./fragment-payments";
import { deliverDirectShopFulfillments, type DirectShopTargetKind } from "./shop-targets";
import { migrationStatements } from "./workerd-harness";

const OWNER = "0xa1";
const FRIEND = "0xb2";
const NOW = 1_800_000_000;
const credited = async () => Response.json({ id: "0x1" });
const refusedWith = (error: string, status = 409) => Response.json({ error }, { status });

interface Bought {
  kind: DirectShopTargetKind;
  packId?: string;
  gift?: boolean;
  outcome?: PaymentOutcome;
  owner?: string;
  gameId?: number;
}

const shop = async () => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  await db
    .prepare(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
       SELECT "value", "value", "value" || '@realms.test', 1, 1, 1, "value" FROM json_each(?)`,
    )
    .bind(JSON.stringify([OWNER, FRIEND]))
    .run();
  const asked: FirstPurchaseGift[] = [];
  const chain = async (gift: FirstPurchaseGift) => {
    asked.push(gift);
    return Response.json({ id: "0x2" });
  };
  let count = 0;
  const pay = async ({ kind, packId, gift = false, outcome = kind, owner = OWNER, gameId = 9 }: Bought) => {
    const receipt = `evm:0x${(count += 1)}`;
    await recordExternalPurchase(
      db,
      "layerswap",
      {
        id: receipt,
        owner,
        chainId: "0x1",
        gameId,
        fragments: 100,
        targetKind: kind,
        packId: packId ?? null,
        gift: gift ? 1 : 0,
        createdAt: NOW,
      },
      { payer: null, paidUnits: 1n },
      outcome,
      receipt,
      NOW + count,
    );
    return receipt;
  };
  const deliverPurchases = async () => {
    await deliverFragmentCredits({ db, creditFragments: credited, now: () => NOW });
    await deliverDirectShopFulfillments({
      db,
      creditPack: credited,
      grantDirectSeal: credited,
      mintGiftCode: async () => {},
    });
  };
  const give = (creditFirstPurchaseGift: (gift: FirstPurchaseGift) => Promise<Response> = chain) =>
    deliverFirstPurchaseGifts({ db, creditFirstPurchaseGift });
  return { db, asked, chain, pay, deliverPurchases, give };
};

const PAYMENTS: [string, Bought][] = [
  ["Fragments", { kind: "fragments" }],
  ["a pack", { kind: "pack", packId: "Refills10" }],
  ["a Seal", { kind: "seal" }],
  ["a Seal given to a friend", { kind: "seal", gift: true }],
];

it.each(PAYMENTS)("gives the gift once to the account whose first payment is %s", async (_, bought) => {
  const { asked, pay, deliverPurchases, give } = await shop();
  await pay(bought);
  await give();
  expect(asked).toEqual([]);
  await deliverPurchases();
  await give();
  await give();
  await pay({ kind: "fragments", gameId: 12 });
  await deliverPurchases();
  await give();
  expect(asked).toEqual([{ chainId: "0x1", gameId: 9, realmsId: OWNER }]);
});

it("gives one gift for two payments at the same moment, and one to each account", async () => {
  const { asked, pay, deliverPurchases, give } = await shop();
  await Promise.all([pay({ kind: "fragments" }), pay({ kind: "seal" }), pay({ kind: "seal", owner: FRIEND })]);
  await deliverPurchases();
  await Promise.all([give(), give()]);
  await give();
  expect(new Set(asked.map(({ realmsId }) => realmsId))).toEqual(new Set([OWNER, FRIEND]));
  expect(asked.every(({ gameId }) => gameId === 9)).toBe(true);
});

it("keeps asking for the gift whose answer is lost, under the same account and game, until one arrives", async () => {
  const { asked, chain, pay, deliverPurchases, give } = await shop();
  await pay({ kind: "fragments" });
  await deliverPurchases();
  await give(async (gift) => {
    await chain(gift);
    throw new Error("the answer is lost");
  });
  await give(async () => refusedWith("value_service_unavailable", 503));
  await give();
  await give();
  const [first] = asked;
  expect(asked).toEqual([first, first]);
});

it("counts a gift the account already holds as given", async () => {
  const { asked, pay, deliverPurchases, give } = await shop();
  await pay({ kind: "fragments" });
  await deliverPurchases();
  await give(async () => refusedWith("pack_already_claimed"));
  await give();
  expect(asked).toEqual([]);
});

it("keeps the gift for a later payment when the first one is refunded or its game has ended", async () => {
  const { asked, pay, deliverPurchases, give } = await shop();
  await pay({ kind: "fragments", outcome: "unfulfilled_daily_cap" });
  await pay({ kind: "pack", packId: "Welcome", outcome: "unfulfilled_game_ended" });
  await deliverPurchases();
  await give();
  expect(asked).toEqual([]);
  await pay({ kind: "fragments" });
  await deliverPurchases();
  await give(async () => refusedWith("game_ended"));
  await give();
  expect(asked).toEqual([]);
  await pay({ kind: "fragments", gameId: 10 });
  await deliverPurchases();
  await give();
  expect(asked).toEqual([{ chainId: "0x1", gameId: 10, realmsId: OWNER }]);
});

it("gives nothing for a payment recorded before gifts were, until the account pays again", async () => {
  const { db, asked, pay, deliverPurchases, give } = await shop();
  await pay({ kind: "fragments", gameId: 3 });
  await deliverPurchases();
  await db.prepare(`DELETE FROM "first_purchase_gifts"`).run();
  await give();
  expect(asked).toEqual([]);
  await pay({ kind: "fragments" });
  await deliverPurchases();
  await give();
  expect(asked).toEqual([{ chainId: "0x1", gameId: 9, realmsId: OWNER }]);
});
