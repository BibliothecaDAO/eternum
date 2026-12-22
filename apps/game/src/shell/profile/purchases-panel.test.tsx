import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { nonEmpty } from "@/testing/non-empty";
import { readsSettled } from "@/testing/settles";
import type { AccountHistory } from "@realms-world/identity";
import { SEAL_PRICE_CENTS, SHOP_PACKS } from "@bibliothecadao/eternum/game-client";
import { formatDollars } from "@bibliothecadao/types";
import { nativeOffers } from "../../../../../contracts/l3/world-native/schema/balance.gen";

vi.mock("../herald", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../herald")>()),
  useDirectory: () => ({ data: { games: [] } }),
}));

import { identityClient } from "@/hooks/context/identity-session";
import { words } from "@/ui/design-system/kit/words";

import { purchaseSummary } from "../shop/fragment-payment";
import { BoughtPanel, CreditedPanel } from "./purchases-panel";

afterEach(() => vi.restoreAllMocks());

const HISTORY: AccountHistory = {
  purchases: [
    {
      id: "q-2",
      rail: "starknet",
      target: { kind: "pack", packId: "Welcome", gift: true },
      cents: SHOP_PACKS.Welcome.cents,
      paidAt: 1_800_000_000,
      refunded: false,
    },
    {
      id: "i-1",
      rail: "stripe",
      target: { kind: "seal", gift: false },
      cents: SEAL_PRICE_CENTS,
      paidAt: 1_799_900_000,
      refunded: true,
    },
  ],
  credits: [
    {
      id: "s1-playtest:fragments:ana",
      chainId: "0x1",
      gameId: 7,
      kind: "fragments",
      amount: 420,
      packId: null,
      codeKind: null,
      label: "S1 playtest",
      createdAt: 1_800_000_100,
    },
    {
      id: "giveaway:ana",
      chainId: "0x1",
      gameId: 7,
      kind: "code",
      amount: null,
      packId: null,
      codeKind: "seal",
      label: "Giveaway",
      createdAt: 1_800_000_200,
    },
  ],
  gifts: [],
  redeemed: [{ kind: "welcome-pack", redeemedAt: 1_799_000_000 }],
};

const EXPEDITION_CREDIT = {
  id: "giveaway:expedition:ana",
  chainId: "0x1",
  gameId: 7,
  kind: "pack" as const,
  amount: null,
  packId: "Expedition",
  codeKind: null,
  label: "Giveaway",
  createdAt: 1_800_000_300,
};

const render = async (history: AccountHistory) => {
  vi.spyOn(identityClient, "accountHistory").mockResolvedValue(history);
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <BoughtPanel owner="0xa1" />
        <CreditedPanel owner="0xa1" />
      </QueryClientProvider>,
    ),
  );
  await readsSettled(client);
  return { container, done: () => act(async () => root.unmount()) };
};

it("lists what the player bought with its price, rail and date, what was credited to their account and why, and the codes they redeemed", async () => {
  const { container, done } = await render(HISTORY);
  const bought = [...container.querySelectorAll("[data-purchase]")].map((row) => row.textContent);
  const welcome = purchaseSummary({ kind: "pack", packId: "Welcome", gift: true }).label;
  expect(bought[0]).toContain(words.shop.giftOf(welcome));
  expect(bought[0]).toContain(formatDollars(SHOP_PACKS.Welcome.cents));
  expect(bought[0]).toContain(words.fragmentsPage.rails.starknet);
  expect(bought[0]).toContain(words.purchases.day(1_800_000_000));
  expect(bought[1]).toContain(words.purchases.refunded);
  expect(bought[1]).not.toContain(formatDollars(SEAL_PRICE_CENTS));

  const credited = [...container.querySelectorAll("[data-credit], [data-redeemed]")].map((row) => row.textContent);
  expect(credited[0]).toContain(words.fragmentsPage.pack(420));
  expect(credited[0]).toContain("S1 playtest");
  expect(credited[0]).toContain(words.purchases.game(7));
  expect(credited[1]).toContain(words.shop.giftCodeOf(purchaseSummary({ kind: "seal" }).label));
  expect(credited[1]).toContain("Giveaway");
  expect(credited[2]).toContain(words.purchases.codeRedeemed);
  await done();
});

it("gives every pack that is sold its own line in what was bought and in what was credited", async () => {
  const sold = Object.entries(nativeOffers).flatMap(([packId, { cents }]) =>
    cents === null ? [] : [{ packId, cents }],
  );
  const { container, done } = await render({
    purchases: sold.map(({ packId, cents }) => ({
      id: `bought:${packId}`,
      rail: "stripe",
      target: { kind: "pack", packId, gift: false },
      cents,
      paidAt: 1_800_000_000,
      refunded: false,
    })),
    credits: sold.map(({ packId }) => ({ ...EXPEDITION_CREDIT, id: `credited:${packId}`, packId })),
    gifts: [],
    redeemed: [],
  });
  const names: Readonly<Record<string, string>> = words.shop.packs;
  for (const { packId, cents } of nonEmpty(sold)) {
    const bought = container.querySelector(`[data-purchase="bought:${packId}"]`)?.textContent;
    expect(bought).toContain(names[packId]);
    expect(bought).toContain(formatDollars(cents));
    expect(container.querySelector(`[data-credit="credited:${packId}"]`)?.textContent).toContain(names[packId]);
  }
  expect(new Set(sold.map(({ packId }) => names[packId])).size).toBe(sold.length);
  await done();
});

it("names a credited pack as the pack it was, never as the Welcome Pack", async () => {
  const { container, done } = await render({ purchases: [], credits: [EXPEDITION_CREDIT], gifts: [], redeemed: [] });
  const row = container.querySelector(`[data-credit="${EXPEDITION_CREDIT.id}"]`)?.textContent;
  expect(row).toContain(purchaseSummary({ kind: "pack", packId: "Expedition" }).label);
  expect(row).not.toContain(purchaseSummary({ kind: "pack", packId: "Welcome" }).label);
  await done();
});

it("says plainly when nothing was bought or credited yet", async () => {
  const { container, done } = await render({ purchases: [], credits: [], gifts: [], redeemed: [] });
  expect(container.textContent).toContain(words.purchases.nothingBought);
  expect(container.textContent).toContain(words.purchases.nothingCredited);
  await done();
});
