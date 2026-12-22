import { formatDollars } from "@bibliothecadao/types";
import { expect, it } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { words } from "@/ui/design-system/kit/words";

import { nativeOffers } from "../../../../../contracts/l3/world-native/schema/balance.gen";
import { creditRowsOf, purchaseRowsOf } from "./account-history-rows";

const PAID_AT = 1_800_000_000;
const NAMES: Readonly<Record<string, string>> = words.shop.packs;
const SOLD = nonEmpty(
  Object.entries(nativeOffers).flatMap(([packId, { cents }]) => (cents === null ? [] : [{ packId, cents }])),
);

it("gives every pack that is sold its own line in what was bought and in what was credited", () => {
  const history = {
    purchases: SOLD.map(({ packId, cents }) => ({
      id: `bought:${packId}`,
      rail: "starknet" as const,
      target: { kind: "pack" as const, packId, gift: false },
      cents,
      paidAt: PAID_AT,
      refunded: false,
    })),
    credits: SOLD.map(({ packId }) => ({
      id: `credited:${packId}`,
      chainId: "0x1",
      gameId: 7,
      kind: "pack" as const,
      amount: null,
      packId,
      codeKind: null,
      label: "Giveaway",
      createdAt: PAID_AT,
    })),
    gifts: [],
    redeemed: [],
  };
  expect(purchaseRowsOf(history).map(({ title, price }) => ({ title, price }))).toEqual(
    SOLD.map(({ packId, cents }) => ({ title: NAMES[packId], price: formatDollars(cents) })),
  );
  expect(creditRowsOf(history, []).map(({ title }) => title)).toEqual(SOLD.map(({ packId }) => NAMES[packId]));
  expect(new Set(SOLD.map(({ packId }) => NAMES[packId])).size).toBe(SOLD.length);
});
