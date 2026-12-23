import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { fragmentGiftEventId, type GiftedSealCode } from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";

import { giftedSealPurchase, useGiftedSealCodes } from "./gifted-seal-codes";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const code = (eventId: string, value: string): GiftedSealCode => ({
  eventId,
  chainId: "0x1",
  gameId: 7,
  purchaseId: value,
  kind: "seal",
  redeemed: false,
  redeemedAt: null,
  code: value,
});

const GIFT = code(fragmentGiftEventId("0x1", 7, "1"), "FRAG2345");
const BOUGHT = code("bought:0x1:7:11", "BUYS2345");

const Listed = () => {
  const gifts = useGiftedSealCodes("0xa1").data?.gifts ?? [];
  return <output>{gifts.map((gift) => gift.code).join(",")}</output>;
};

const openList = async (client: QueryClient) => {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Listed />
      </QueryClientProvider>,
    ),
  );
  return { container, close: () => act(async () => root.unmount()) };
};

const wait = (milliseconds: number) => act(async () => void (await vi.advanceTimersByTimeAsync(milliseconds)));

it("asks again after a gift was bought until its code is listed, whatever codes money bought", async () => {
  vi.useFakeTimers();
  const list = vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  const client = new QueryClient();
  const { container, close } = await openList(client);
  const purchase = giftedSealPurchase(client, "0xa1", 7);
  await wait(1);
  list.mockResolvedValue({ gifts: [BOUGHT] });
  void purchase.awaitCode();
  await wait(1);
  expect(container.textContent).toBe("BUYS2345");
  list.mockResolvedValue({ gifts: [BOUGHT, GIFT] });
  await wait(3_000);
  expect(container.textContent).toBe("BUYS2345,FRAG2345");
  const asked = list.mock.calls.length;
  await wait(120_000);
  expect(list).toHaveBeenCalledTimes(asked);
  await close();
  client.clear();
});

it("waits for both codes when a second gift is bought before the first one's code came", async () => {
  vi.useFakeTimers();
  const list = vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  const client = new QueryClient();
  const { container, close } = await openList(client);
  for (const _ of [1, 2]) {
    const purchase = giftedSealPurchase(client, "0xa1", 7);
    await wait(1);
    void purchase.awaitCode();
    await wait(1);
  }
  list.mockResolvedValue({ gifts: [GIFT] });
  await wait(3_000);
  list.mockResolvedValue({ gifts: [GIFT, code(fragmentGiftEventId("0x1", 7, "2"), "NEXT2345")] });
  await wait(3_000);
  expect(container.textContent).toBe("FRAG2345,NEXT2345");
  await close();
  client.clear();
});

it("stops asking after half a minute for a code not made yet, and lists it the next time it opens", async () => {
  vi.useFakeTimers();
  const list = vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  const client = new QueryClient();
  const first = await openList(client);
  void giftedSealPurchase(client, "0xa1", 7).awaitCode();
  await wait(60_000);
  const asked = list.mock.calls.length;
  await wait(120_000);
  expect(list).toHaveBeenCalledTimes(asked);
  await first.close();
  list.mockResolvedValue({ gifts: [GIFT] });
  const next = await openList(client);
  await wait(1);
  expect(next.container.textContent).toBe("FRAG2345");
  await next.close();
  client.clear();
});
