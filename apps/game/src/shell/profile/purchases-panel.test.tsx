import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { AccountHistory } from "@realms-world/identity";
import { SEAL_PRICE_CENTS, SHOP_PACK_PRICE_CENTS } from "@bibliothecadao/eternum/game-client";
import { formatDollars } from "@bibliothecadao/types";

vi.mock("../herald", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../herald")>()),
  useDirectory: () => ({ data: { games: [] } }),
}));

import { identityClient } from "@/hooks/context/identity-session";
import { FRAGMENTS_PAGE_WORDS, PURCHASES_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

import { purchaseSummary } from "../shop/fragment-payment";
import { BoughtPanel, CreditedPanel } from "./purchases-panel";

afterEach(() => vi.restoreAllMocks());

const HISTORY: AccountHistory = {
  purchases: [
    {
      id: "q-2",
      rail: "starknet",
      target: { kind: "pack", packId: "Welcome", gift: true },
      cents: SHOP_PACK_PRICE_CENTS.Welcome,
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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.spyOn(identityClient, "accountHistory").mockResolvedValue(history);
  vi.spyOn(identityClient, "giftedSealCodes").mockResolvedValue({ gifts: [] });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <BoughtPanel owner="0xa1" />
        <CreditedPanel owner="0xa1" />
      </QueryClientProvider>,
    ),
  );
  await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
  return { container, done: () => act(async () => root.unmount()) };
};

it("lists what the player bought with its price, rail and date, what was credited to their account and why, and the codes they redeemed", async () => {
  const { container, done } = await render(HISTORY);
  const bought = [...container.querySelectorAll("[data-purchase]")].map((row) => row.textContent);
  const welcome = purchaseSummary(0, { kind: "pack", packId: "Welcome", gift: true }).label;
  expect(bought[0]).toContain(SHOP_WORDS.giftOf(welcome));
  expect(bought[0]).toContain(formatDollars(SHOP_PACK_PRICE_CENTS.Welcome));
  expect(bought[0]).toContain(FRAGMENTS_PAGE_WORDS.rails.starknet);
  expect(bought[0]).toContain(PURCHASES_WORDS.day(1_800_000_000));
  expect(bought[1]).toContain(PURCHASES_WORDS.refunded);
  expect(bought[1]).not.toContain(formatDollars(SEAL_PRICE_CENTS));

  const credited = [...container.querySelectorAll("[data-credit], [data-redeemed]")].map((row) => row.textContent);
  expect(credited[0]).toContain(FRAGMENTS_PAGE_WORDS.pack(420));
  expect(credited[0]).toContain("S1 playtest");
  expect(credited[0]).toContain(PURCHASES_WORDS.game(7));
  expect(credited[1]).toContain(SHOP_WORDS.giftCodeOf(purchaseSummary(0, { kind: "seal" }).label));
  expect(credited[1]).toContain("Giveaway");
  expect(credited[2]).toContain(PURCHASES_WORDS.codeRedeemed);
  await done();
});

it("names a credited pack as the pack it was, never as the Welcome Pack", async () => {
  const { container, done } = await render({ purchases: [], credits: [EXPEDITION_CREDIT], redeemed: [] });
  const row = container.querySelector(`[data-credit="${EXPEDITION_CREDIT.id}"]`)?.textContent;
  expect(row).toContain(purchaseSummary(0, { kind: "pack", packId: "Expedition" }).label);
  expect(row).not.toContain(purchaseSummary(0, { kind: "pack", packId: "Welcome" }).label);
  await done();
});

it("says plainly when nothing was bought or credited yet", async () => {
  const { container, done } = await render({ purchases: [], credits: [], redeemed: [] });
  expect(container.textContent).toContain(PURCHASES_WORDS.nothingBought);
  expect(container.textContent).toContain(PURCHASES_WORDS.nothingCredited);
  await done();
});
