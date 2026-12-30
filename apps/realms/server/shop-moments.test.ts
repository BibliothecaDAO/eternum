import type { PackClaim, PackForSale, ShopStanding } from "@bibliothecadao/eternum/game-client";
import { expect, it } from "vitest";

import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { nativeOffers } from "../../../contracts/l3/world-native/schema/balance.gen";
import type { IdentityAuth } from "./auth";
import { recordExternalPurchase } from "./external-purchases";
import type { PackCredit } from "./fragment-credit";
import { settlePurchaseOutcome } from "./fragment-payments";
import { handleFragmentPrice } from "./fragment-price";
import { deliverDirectShopFulfillments } from "./shop-targets";
import { migrationStatements } from "./workerd-harness";

const OWNER = "0xa1";
const NOW = 1_800_000_000;
const GAME = { chainId: "0x1", gameId: 9 };
const SETTLEMENT = 0;
const CITY = 1;
const KINGDOM = 2;
const EMPIRE = 3;
const STARTING: ShopStanding = {
  castleLevel: SETTLEMENT,
  veilBossBeaten: false,
  boonDay: null,
  sellsSeasonItems: false,
};
const EVERY_MOMENT: ShopStanding = { castleLevel: EMPIRE, veilBossBeaten: true, boonDay: 12, sellsSeasonItems: true };

const auth = { api: { getSession: async () => ({ user: { realmsId: OWNER } }) } } as unknown as IdentityAuth;

const shop = async () => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  await db
    .prepare(
      `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
       SELECT "value", "value", "value" || '@realms.test', 1, 1, 1, "value" FROM json_each(?)`,
    )
    .bind(JSON.stringify([OWNER]))
    .run();
  const claimedPacks = new Set<PackClaim>();
  const readEntitlements = async () => ({ sealHeld: false, claimedPacks });
  let standing: ShopStanding | null = STARTING;
  const ask = async (packId: PackForSale) => {
    const answer = await handleFragmentPrice(
      new Request(`https://realms.test/api/shop/fragments?chain=0x1&game=9&targetKind=pack&packId=${packId}`),
      auth,
      {
        db,
        access: async () => true,
        readEntitlements,
        readStanding: async () => {
          if (!standing) throw new Error("the shard is silent");
          return standing;
        },
        readLordsQuote: async (cents) => BigInt(cents) * 10n ** 18n,
        payee: { token: "0x55", treasury: "0x7a", veLords: "0x91b" },
        now: () => NOW,
      },
    );
    const body = (await answer.json()) as { cents?: number; error?: string; quote?: unknown };
    return { status: answer.status, answer: body.error ?? body.cents, quoted: body.quote !== undefined };
  };
  const answerTo = async (packId: PackForSale) => (await ask(packId)).answer;
  const quotedClaims = async () =>
    (await db.prepare(`SELECT "pack_id" AS "claim" FROM "fragment_quotes"`).all<{ claim: string }>()).results.map(
      ({ claim }) => claim,
    );
  let count = 0;
  const pay = async (claim: string) => {
    const receipt = `evm:0x${(count += 1)}`;
    const outcome = await settlePurchaseOutcome(db, {
      owner: OWNER,
      createdAt: NOW,
      expired: false,
      paidEnough: true,
      targetKind: "pack",
      packId: claim,
      ...GAME,
      receipt,
      readEntitlements,
    });
    await recordExternalPurchase(
      db,
      "layerswap",
      {
        id: receipt,
        owner: OWNER,
        ...GAME,
        fragments: 299,
        targetKind: "pack",
        packId: claim,
        gift: 0,
        createdAt: NOW,
      },
      { payer: null, paidUnits: 1n },
      outcome,
      receipt,
      NOW,
    );
    return receipt;
  };
  const outcomeOf = (receipt: string) =>
    db.prepare(`SELECT "outcome" FROM "store_receipts" WHERE "receipt" = ?`).bind(receipt).first<string>("outcome");
  const deliver = (creditPack: (credit: PackCredit) => Promise<Response>) =>
    deliverDirectShopFulfillments({ db, creditPack });
  return {
    ask,
    answerTo,
    quotedClaims,
    pay,
    outcomeOf,
    deliver,
    claimedPacks,
    stand: (next: ShopStanding | null) => {
      standing = next;
    },
  };
};

it.each([
  ["City", { castleLevel: SETTLEMENT }, { castleLevel: CITY }],
  ["Kingdom", { castleLevel: CITY }, { castleLevel: KINGDOM }],
  ["Empire", { castleLevel: KINGDOM }, { castleLevel: EMPIRE }],
  ["Boss", { veilBossBeaten: false }, { veilBossBeaten: true }],
  ["Boon", { boonDay: null }, { boonDay: 12 }],
  ["SwordsShields5", { sellsSeasonItems: false }, { sellsSeasonItems: true }],
] as const)(
  "sells the %s pack at its row's price once its moment has come, and not before",
  async (packId, before, after) => {
    const { ask, answerTo, stand } = await shop();
    stand({ ...EVERY_MOMENT, ...before });
    expect(await ask(packId)).toMatchObject({ status: 409, answer: "offer_not_open", quoted: false });
    stand({ ...STARTING, ...after });
    expect(await answerTo(packId)).toBe(nativeOffers[packId].cents);
  },
);

it("keeps a reached castle's pack open for a Realm that has grown past it", async () => {
  const { answerTo, stand } = await shop();
  stand({ ...STARTING, castleLevel: EMPIRE });
  expect(await answerTo("City")).toBe(nativeOffers.City.cents);
});

it("refuses an offer already taken, on the chain or by a payment still on its way", async () => {
  const { answerTo, claimedPacks, pay, stand } = await shop();
  stand(EVERY_MOMENT);
  claimedPacks.add("City");
  await pay("Kingdom");
  expect(await answerTo("City")).toBe("pack_already_claimed");
  expect(await answerTo("Kingdom")).toBe("pack_already_claimed");
  expect(await answerTo("Empire")).toBe(nativeOffers.Empire.cents);
});

it("sells the Boon pack once for each Boon", async () => {
  const { answerTo, claimedPacks, pay, quotedClaims, stand } = await shop();
  stand(EVERY_MOMENT);
  await answerTo("Boon");
  await pay("Boon:12");
  expect(await answerTo("Boon")).toBe("pack_already_claimed");
  stand({ ...EVERY_MOMENT, boonDay: null });
  expect(await answerTo("Boon")).toBe("offer_not_open");
  stand({ ...EVERY_MOMENT, boonDay: 14 });
  expect(await answerTo("Boon")).toBe(nativeOffers.Boon.cents);
  expect(await quotedClaims()).toEqual(["Boon:12", "Boon:14"]);
  claimedPacks.add("Boon:14");
  expect(await answerTo("Boon")).toBe("pack_already_claimed");
});

it("honours a Boon pack paid after its day for the day it was bought", async () => {
  const { deliver, outcomeOf, pay, stand } = await shop();
  stand({ ...EVERY_MOMENT, boonDay: null });
  const receipt = await pay("Boon:12");
  const sent: PackCredit[] = [];
  await deliver(async (credit) => {
    sent.push(credit);
    return Response.json({ id: "0x2" });
  });
  expect(sent).toEqual([{ ...GAME, realmsId: OWNER, id: receipt, packId: "Boon", boonDay: 12 }]);
  expect(await outcomeOf(receipt)).toBe("pack");
});

it("owes the refund of a pack whose game ended before it arrived", async () => {
  const { deliver, outcomeOf, pay } = await shop();
  const receipt = await pay("Boon:12");
  await deliver(async () => Response.json({ error: "game_ended" }, { status: 409 }));
  expect(await outcomeOf(receipt)).toBe("unfulfilled_game_ended");
});

it("sells no moment's pack while the shard cannot say where the Realm stands", async () => {
  const { ask, answerTo, stand } = await shop();
  stand(null);
  expect(await ask("City")).toMatchObject({ status: 503, answer: "shop_unavailable", quoted: false });
  expect(await answerTo("Refills10")).toBe(nativeOffers.Refills10.cents);
});
