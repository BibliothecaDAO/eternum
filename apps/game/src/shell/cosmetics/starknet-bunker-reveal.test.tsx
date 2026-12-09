import { act } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { words } from "@/ui/design-system/kit/words";
import { fragmentsItem } from "@/ui/features/frontier/value/shop-items";
import type { Session } from "@realms-world/identity";

import { accountAnswers, leaveThePage } from "../standing-prompts-fixture";
import { StarknetBunkerReveal } from "./starknet-bunker-reveal";

const PLAYER = "0x7";
const SESSION = {
  session: { id: "s", expiresAt: "2026-12-01T00:00:00Z", userId: PLAYER },
  user: { id: PLAYER, realmsId: PLAYER, name: "Player", email: "player@mail.test" },
} satisfies Session;

let service = accountAnswers();
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  service = accountAnswers();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  vi.spyOn(identityClient, "getSession").mockResolvedValue(SESSION);
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => service.add(additions));
  useIdentitySessionStore.getState().applySession(SESSION);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  await leaveThePage("another");
  vi.restoreAllMocks();
});

let client = new QueryClient();

const showWithGrant = async (granted: boolean) => {
  await act(async () =>
    client.setQueryData(["shell", "directory", PLAYER], {
      games: [{ chainId: "0x1", game_id: 1, player_state: { starknet_skin: granted } }],
    }),
  );
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <StarknetBunkerReveal clear />
      </QueryClientProvider>,
    ),
  );
  await act(async () => {});
  await act(async () => {});
  return document.querySelector<HTMLElement>('[role="dialog"]');
};

it("reveals the Starknet Bunker and its 100 Fragments once the grant shows, and never again for the account", async () => {
  expect(await showWithGrant(false)).toBeNull();

  const reveal = await showWithGrant(true);
  expect(reveal?.getAttribute("aria-label")).toBe(words.cosmetics.bunkerReveal.title);
  expect([...reveal!.querySelectorAll("li")].map((card) => card.textContent)).toEqual([
    `${words.cosmetics.bunkerReveal.figure}${words.cosmetics.bunkerReveal.label}`,
    `${fragmentsItem(100).figure}${fragmentsItem(100).label}`,
  ]);
  expect([...service.seen]).toEqual(["starknet-bunker"]);

  await act(async () =>
    [...reveal!.querySelectorAll("button")].find((b) => b.textContent === words.shop.collect)!.click(),
  );
  expect(document.querySelector('[role="dialog"]')).toBeNull();

  await act(async () => root.unmount());
  root = createRoot(container);
  await leaveThePage("another");
  expect(await showWithGrant(true)).toBeNull();
});
