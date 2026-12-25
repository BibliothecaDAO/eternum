import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { REALM_SKIN_FAMILIES } from "@bibliothecadao/eternum";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { standGameInterfaceInTestPage } from "@/testing/game-interface";
import { words } from "@/ui/design-system/kit/words";
import type { Session } from "@realms-world/identity";

import { WALLET_PATH } from "../profile/settings-route";
import { accountAnswers, ClearPlace, leaveThePage } from "../standing-prompts-fixture";
import { StarknetBunkerAskPopup } from "./starknet-bunker-ask";

const PLAYER = "0x7";
const sessionOf = (address: string | null) =>
  ({
    session: { id: "s", expiresAt: "2026-12-01T00:00:00Z", userId: PLAYER },
    user: { id: PLAYER, realmsId: PLAYER, name: "Player", email: "player@mail.test", address },
  }) satisfies Session;

let service = accountAnswers();
let client = new QueryClient();
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let where = "";

const Where = () => {
  const location = useLocation();
  where = `${location.pathname}${location.hash}`;
  return null;
};

const signIn = async (address: string | null) => {
  vi.spyOn(identityClient, "getSession").mockResolvedValue(sessionOf(address));
  await act(async () => useIdentitySessionStore.getState().applySession(sessionOf(address)));
};

beforeEach(() => {
  standGameInterfaceInTestPage();
  service = accountAnswers();
  where = "";
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => service.add(additions));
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

const show = async ({ address, granted }: { address: string | null; granted: boolean | null }) => {
  await signIn(address);
  if (granted !== null)
    await act(async () =>
      client.setQueryData(["shell", "directory", PLAYER], {
        games: [
          {
            chainId: "0x1",
            game_id: 1,
            player_state: { skins: granted ? [REALM_SKIN_FAMILIES.STARKNET_REALM_SKIN] : [] },
          },
        ],
      }),
    );
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/play"]}>
          <Routes>
            <Route path="*" element={<Where />} />
          </Routes>
          <ClearPlace place="home" />
          <StarknetBunkerAskPopup />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  await act(async () => {});
  await act(async () => {});
  return document.querySelector<HTMLElement>('[role="dialog"]');
};

it("asks a player with no Starknet wallet once to link one for the Starknet Bunker, and its button opens the wallet page", async () => {
  const ask = await show({ address: null, granted: false });
  expect(ask?.getAttribute("aria-label")).toBe(words.cosmetics.bunkerAsk.title);
  expect(ask?.textContent).toContain(words.cosmetics.bunkerAsk.line(100));
  expect([...service.seen]).toEqual(["starknet-bunker-ask"]);

  await act(async () =>
    [...ask!.querySelectorAll("button")].find((b) => b.textContent === words.cosmetics.connectWallet)!.click(),
  );
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(where).toBe(WALLET_PATH);

  await act(async () => root.unmount());
  root = createRoot(container);
  await leaveThePage("another");
  expect(await show({ address: null, granted: false })).toBeNull();
});

it("never asks a player who has a Starknet wallet or already holds the Starknet Bunker", async () => {
  expect(await show({ address: "0x269c", granted: false })).toBeNull();
  await act(async () => root.unmount());
  root = createRoot(container);
  expect(await show({ address: null, granted: true })).toBeNull();
  expect([...service.seen]).toEqual([]);
});

it("asks nothing while the player's games are still loading, so an unlinked holder of the Starknet Bunker is never offered it", async () => {
  vi.spyOn(client, "fetchQuery").mockReturnValue(new Promise(() => {}));
  expect(await show({ address: null, granted: null })).toBeNull();
  expect([...service.seen]).toEqual([]);
});
