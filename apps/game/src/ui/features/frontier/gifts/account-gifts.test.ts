import { NativeFactStore } from "@bibliothecadao/eternum/game-client";
import { creditKeyOf, type SentGift } from "@realms-world/identity";
import { expect, it } from "vitest";

import { nativeOffers } from "../../../../../../../contracts/l3/world-native/schema/balance.gen";
import { nonEmpty } from "@/testing/non-empty";

import { readAccountGifts } from "./account-gifts";

const AT = { chainId: "0x1", gameId: 7, account: 0xa1n };

it("reveals every pack that is sold once it arrives", () => {
  const sold = nonEmpty(
    Object.entries(nativeOffers).flatMap(([packId, { cents }]) => (cents === null ? [] : [packId])),
  );
  const store = new NativeFactStore();
  store.applyFacts(
    sold.map((packId, index) => ({
      model: "PackCredit",
      key: `0x${index + 1}`,
      value: { game_id: AT.gameId, id: `0x${index + 1}`, account: "0xa1", pack_id: packId },
    })),
  );
  const sent = sold.map(
    (_, index): SentGift => ({
      credit: creditKeyOf(BigInt(index + 1)),
      chainId: AT.chainId,
      gameId: AT.gameId,
      reason: null,
      past: false,
    }),
  );
  const { fresh, unlisted } = readAccountGifts(store, AT, sent);
  expect(fresh.map((gift) => (gift.kind === "pack" ? gift.packId : gift.kind)).sort()).toEqual([...sold].sort());
  expect(unlisted).toEqual([]);
});
