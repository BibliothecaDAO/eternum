import { catalogOrder, orders } from "@bibliothecadao/types";
import { afterEach, expect, it, vi } from "vitest";

import { nonEmpty } from "@/testing/non-empty";
import { orderMeaning } from "@/ui/design-system/icon-meaning";

import { realmAllegiance } from "./order-emblem";

afterEach(() => vi.restoreAllMocks());

it("reads every Order's realm as its Aspect's, with the Order beside it", () => {
  for (const { orderId, aspect, fullOrderName } of nonEmpty(orders.filter(({ aspect }) => aspect !== null)))
    expect(realmAllegiance(orderId)).toEqual({ aspect, order: { name: fullOrderName, crest: orderMeaning(orderId) } });
});

it("takes the realm's own Aspect over its Order's", () => {
  expect(realmAllegiance(1, 3)?.aspect).toBe(3);
});

it("has none for a realm with no Aspect, and says so loudly in dev", () => {
  const loud = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const godless = catalogOrder(0).orderId;
  expect([realmAllegiance(godless), realmAllegiance(undefined)]).toEqual([null, null]);
  expect(loud).toHaveBeenCalledWith("realm_without_aspect", { order: godless });
  expect(loud).toHaveBeenCalledWith("realm_without_aspect", { order: null });
});
