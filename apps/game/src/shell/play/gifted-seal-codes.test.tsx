import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { fragmentGiftEventId, type GiftedSealCode } from "@realms-world/identity";

import { identityClient } from "@/hooks/context/identity-session";

import { useGiftedSealCodes } from "./gifted-seal-codes";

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

const Listed = () => {
  const gifts = useGiftedSealCodes("0xa1", { gameId: 7, count: 1 }).data?.gifts ?? [];
  return <output>{gifts.map((gift) => gift.code).join(",")}</output>;
};

it("keeps waiting for a Fragments gift's code while the list holds only a code bought with money in that game", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const bought = code("bought:0x1:7:11", "BUYS2345");
  const fragmentsGift = code(fragmentGiftEventId("0x1", 7, "1"), "FRAG2345");
  const list = vi
    .spyOn(identityClient, "giftedSealCodes")
    .mockResolvedValueOnce({ gifts: [bought] })
    .mockResolvedValue({ gifts: [bought, fragmentsGift] });
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <Listed />
      </QueryClientProvider>,
    ),
  );
  await vi.waitFor(() => expect(container.textContent).toBe("BUYS2345"));
  await vi.waitFor(() => expect(container.textContent).toBe("BUYS2345,FRAG2345"), { timeout: 4_500 });
  expect(list).toHaveBeenCalledTimes(2);
  await act(async () => root.unmount());
});

it("stops asking after ten tries for a code not minted yet, and lists it the next time the shop opens", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  const list = vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const open = async () => {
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

  const first = await open();
  await wait(120_000);
  expect(list).toHaveBeenCalledTimes(10);
  expect(first.container.textContent).toBe("");
  await first.close();

  list.mockResolvedValue({ gifts: [code(fragmentGiftEventId("0x1", 7, "1"), "FRAG2345")] });
  const next = await open();
  await wait(1);
  expect(next.container.textContent).toBe("FRAG2345");
  await wait(120_000);
  expect(list).toHaveBeenCalledTimes(11);
  await next.close();
  client.clear();
});
