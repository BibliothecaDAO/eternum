import { StrictMode } from "react";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";

vi.mock("@/hooks/context/starknet-provider", () => ({
  get StarknetProvider() {
    return StandInStarknetProvider;
  },
}));

import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { buttonSaying, leaveLauncherPages, openLauncherPage, press, settled } from "@/testing/launcher-page";
import { installWallet, StandInStarknetProvider } from "@/ui/modules/identity/test-wallet.test-support";
import { OwnerWindow } from "./owner-window";
import { rememberOpened } from "@/ui/modules/identity/wallet-holder";
import { words } from "@/ui/design-system/kit/words";

const LINKED = "0x04a1000000000000000000000000000000000000000000000000000000003e9f";
const OTHER = "0x0777000000000000000000000000000000000000000000000000000000000001";
const CALLS = [{ contractAddress: "0x10e5", entrypoint: "mint", calldata: [LINKED, "1000", "0"] }];

const PAY = words.fragmentsPage.payIn(500, "ETH");

const openSend = async () => {
  const landed = vi.fn();
  const { page: container } = await openLauncherPage(
    {
      "/shop": (
        <StrictMode>
          <StandInStarknetProvider>
            <OwnerWindow
              title={words.fragmentsPage.walletPay.pick}
              body={[]}
              calls={CALLS}
              owner={LINKED}
              product={words.shop.packs.Welcome}
              verb={PAY}
              onAsking={() => {}}
              onSent={() => {}}
              onLanded={landed}
              onClose={() => {}}
            />
          </StandInStarknetProvider>
        </StrictMode>
      ),
    },
    { at: "/shop" },
  );
  return { container, landed };
};

const buttonsOf = (container: HTMLElement) =>
  [...container.querySelectorAll("button")]
    .filter((button) => button.getAttribute("aria-label") !== words.close)
    .map((button) => button.textContent);
const payOnceReady = async (container: HTMLElement) => {
  await settled(() => expect(buttonSaying(container, PAY)).toBeDefined());
  await press(container, PAY);
};

beforeAll(giveTestPageAnInterfaceSurface);
beforeEach(() => {
  vi.spyOn(identityClient, "getSession").mockImplementation(async () => useIdentitySessionStore.getState().session);
  useIdentitySessionStore.setState({ status: "anonymous", session: null, error: null });
});

afterEach(async () => {
  await leaveLauncherPages();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("prompts the wallet that holds the linked address, with one transaction and no wallet to pick", async () => {
  const ready = installWallet("argentX", { account: OTHER });
  const braavos = installWallet("braavos", { account: LINKED });
  const { container, landed } = await openSend();
  await payOnceReady(container);
  await settled(() => expect(landed).toHaveBeenCalledOnce());
  expect(braavos.transactions()).toEqual([
    [{ contract_address: "0x10e5", entry_point: "mint", calldata: [LINKED, "1000", "0"] }],
  ]);
  expect(ready.transactions()).toEqual([]);
  expect(ready.connections()).toEqual([]);
  expect(container.textContent).not.toContain("Ready");
  expect(container.textContent).not.toContain("Braavos");
});

it("refuses a wallet that answers with another account, naming the linked address, and signs nothing", async () => {
  // This browser last opened the linked wallet in Ready's extension, which has since changed account.
  rememberOpened(LINKED, "argentX");
  const ready = installWallet("argentX", { account: OTHER });
  const { container, landed } = await openSend();
  await payOnceReady(container);
  await settled(() => expect(container.textContent).toContain(words.wallet.wrongWallet("0x04a1…3e9f")));
  expect(ready.transactions()).toEqual([]);
  expect(landed).not.toHaveBeenCalled();
  expect(buttonsOf(container)).toEqual([words.wallet.tryAgain, words.fragmentsPage.walletPay.pick]);

  // The other account's visit does not unseat the linked wallet: the next send refuses it again, and offers no wallets.
  const next = await openSend();
  await payOnceReady(next.container);
  await settled(() => expect(next.container.textContent).toContain(words.wallet.wrongWallet("0x04a1…3e9f")));
  expect(buttonsOf(next.container)).toEqual([words.wallet.tryAgain, words.fragmentsPage.walletPay.pick]);
});

it("opens a locked wallet with one connection prompt and goes on into the transaction with no further click", async () => {
  rememberOpened(LINKED, "argentX");
  const ready = installWallet("argentX", { account: LINKED, locked: true });
  const { container, landed } = await openSend();
  await payOnceReady(container);
  await settled(() => expect(landed).toHaveBeenCalledOnce());
  expect(ready.connections()).toHaveLength(1);
  expect(ready.transactions()).toHaveLength(1);
});

it("asks which wallet only where this browser never opened it, and opens it unasked from then on", async () => {
  const ready = installWallet("argentX", { account: LINKED, locked: true });
  installWallet("braavos", { account: OTHER, locked: true });
  const first = await openSend();
  await settled(() => expect(first.container.textContent).toContain(words.wallet.chooseWallet));
  expect(ready.connections()).toEqual([]);
  await press(first.container, "Ready");
  await settled(() => expect(first.landed).toHaveBeenCalledOnce());

  installWallet("braavos", { account: OTHER, locked: true });
  const again = installWallet("argentX", { account: LINKED, locked: true });
  const second = await openSend();
  await payOnceReady(second.container);
  await settled(() => expect(second.landed).toHaveBeenCalledOnce());
  expect(again.transactions()).toHaveLength(1);
});

it("prompts the wallet only once the button named for the action is pressed", async () => {
  rememberOpened(LINKED, "argentX");
  const ready = installWallet("argentX", { account: LINKED, locked: true });
  const { container, landed } = await openSend();
  await settled(() => expect(buttonsOf(container)).toEqual([PAY]));
  expect(ready.connections()).toEqual([]);
  await press(container, PAY);
  await settled(() => expect(landed).toHaveBeenCalledOnce());
  expect(ready.transactions()).toHaveLength(1);
});

it("offers Try again when the wallet declines, which prompts the same wallet once more", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const ready = installWallet("argentX", { account: LINKED, approves: false });
  const { container, landed } = await openSend();
  await payOnceReady(container);
  await settled(() => expect(container.textContent).toContain(words.wallet.paymentFailed));
  expect(ready.transactions()).toHaveLength(1);
  await press(container, words.wallet.tryAgain);
  await settled(() => expect(ready.transactions()).toHaveLength(2));
  expect(landed).not.toHaveBeenCalled();
});

it("leaves Pay live while the linked wallet never answers, and prompts it once more", async () => {
  rememberOpened(LINKED, "argentX");
  const ready = installWallet("argentX", { account: LINKED, answers: false });
  const { container, landed } = await openSend();
  await payOnceReady(container);
  await settled(() => expect(ready.connections()).toHaveLength(1));
  expect(container.textContent).toContain(words.wallet.checkWallet);
  expect(buttonSaying(container, PAY)!.disabled).toBe(false);
  await press(container, PAY);
  await settled(() => expect(ready.connections()).toHaveLength(2));
  expect(ready.transactions()).toEqual([]);
  expect(landed).not.toHaveBeenCalled();
});
