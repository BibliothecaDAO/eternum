import { backupProofMessage } from "@realms-world/identity";
import { backupAddCall, backupRemoveCall } from "@realms-world/identity/wallet";
import { act, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, type MockInstance, vi } from "vitest";
import { create } from "zustand";

import { identityClient } from "@/hooks/context/identity-session";
import { appQueryClient } from "@/runtime/query-client";
import { LAB_WALLET_STANDINGS } from "@/shell/lab/app-lab-fixtures";
import { useAnnouncedBanner } from "@/shell/standing-prompts";
import { settled } from "@/testing/launcher-page";
import { REALMS_WALLET_ADDRESS, signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";
import { useOpeningStore } from "@/ui/features/frontier/opening/opening-store";

import { DeliveryWindow } from "../shop/pay/delivery-window";
import { PrizeWalletWindow } from "./prize-wallet-window";
import { SettingsWindow } from "./settings-window";
import { WalletAlert } from "./wallet-alert";
import { WalletBackupWindow } from "./wallet-backup-window";

const privy = vi.hoisted(() => ({ sign: vi.fn<(message: string) => Promise<string>>(), opened: 0 }));
const useConnected = create<{ wallet: object | null }>(() => ({ wallet: null }));
const MASK = () => ({
  type: "ethereum",
  address: LAB_WALLET_STANDINGS.held.backup,
  meta: { name: "MetaMask" },
  sign: privy.sign,
});

vi.mock("@privy-io/react-auth", () => ({
  PrivyProvider: ({ children }: { children: ReactNode }) => children,
  usePrivy: () => ({ ready: true }),
  useWallets: () => ({ ready: true }),
  useActiveWallet: () => ({ wallet: useConnected().wallet }),
  useConnectWallet: () => ({
    connectWallet: () => {
      privy.opened += 1;
      useConnected.setState({ wallet: MASK() });
    },
  }),
}));
vi.mock("@privy-io/react-auth/solana", () => ({ toSolanaWalletConnectors: () => ({}) }));

const said = words.wallet.backup;
const BACKUP = shortAddress(LAB_WALLET_STANDINGS.held.backup);
const PROOF = "0x5160";
const PAID = {
  quoteId: "123e4567-e89b-12d3-a456-426614174000",
  fragments: 1_000,
  owner: null,
  nonce: null,
  hash: "0xab",
  expiresAt: null,
  at: Date.now(),
} as const;

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let player: ReturnType<typeof signInTestPlayer>;
let readStanding: MockInstance<typeof identityClient.readWalletStanding>;

beforeEach(() => {
  useConnected.setState({ wallet: null });
  privy.opened = 0;
  privy.sign.mockReset().mockResolvedValue(PROOF);
  player = signInTestPlayer();
  readStanding = vi.spyOn(identityClient, "readWalletStanding");
});

afterEach(async () => {
  await page.close();
  player.leave();
});

const standAs = (standing: keyof typeof LAB_WALLET_STANDINGS) =>
  readStanding.mockResolvedValue(LAB_WALLET_STANDINGS[standing]);

const openBackup = async () => {
  page = await openWindowInTestPage(<WalletBackupWindow privyAppId="privy" onClose={() => {}} />);
};

const confirm = async (verb: string) => {
  await settled(() => expect(page.button(verb)?.disabled).toBe(false));
  await page.press(verb);
};

const HeadlineBanner = () => {
  useAnnouncedBanner("news:1");
  return null;
};

const buy = async (rail: "evm" | "solana", beside: ReactNode = null) => {
  vi.spyOn(identityClient, "externalQuoteStatus").mockResolvedValue({ state: "delivered", fragments: 1_000 });
  vi.spyOn(identityClient, "accountPartners").mockResolvedValue({ privyAppId: "privy", partners: [] });
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation(async ({ seen }) => ({
    reached: [],
    seen: seen ?? [],
  }));
  useConnected.setState({ wallet: MASK() });
  const onDone = vi.fn();
  page = await openWindowInTestPage(
    <>
      {beside}
      <DeliveryWindow
        inFlight={{ ...PAID, rail }}
        questBonusPercent={null}
        onSettled={() => {}}
        onAgain={() => {}}
        onClose={() => {}}
        onDone={onDone}
      />
    </>,
  );
  await settled(() => expect(page.button(words.shop.collect)).toBeTruthy());
  await act(async () => {});
  await page.press(words.shop.collect);
  return onDone;
};

it("adds the connected Ethereum wallet once it signed for this Realms wallet and the passkey confirmed", async () => {
  standAs("open");
  await openBackup();
  await settled(() => expect(page.button(said.choose)).toBeTruthy());
  await page.press(said.choose);
  expect(privy.opened).toBe(1);
  await page.press(said.use);
  expect(privy.sign).toHaveBeenCalledWith(backupProofMessage(REALMS_WALLET_ADDRESS));
  await settled(() => expect(page.text()).toContain(said.confirmLine(BACKUP)));
  await confirm(words.wallet.confirmPasskey);
  await settled(() => expect(page.text()).toContain(said.added));
  expect(player.identity.build.mock.lastCall![0]).toEqual([
    backupAddCall(REALMS_WALLET_ADDRESS, LAB_WALLET_STANDINGS.held.backup),
  ]);
  expect(player.identity.execute.mock.lastCall![2]).toBe(PROOF);
});

it("offers the wallet already connected in the Shop first, and sends nothing when it does not sign", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  standAs("open");
  useConnected.setState({ wallet: MASK() });
  privy.sign.mockRejectedValue(new Error("rejected"));
  await openBackup();
  await settled(() => expect(page.text()).toContain(said.connected(BACKUP)));
  await page.press(said.use);
  await settled(() => expect(page.text()).toContain(said.declined));
  expect(privy.opened).toBe(0);
  expect(player.identity.build).not.toHaveBeenCalled();
});

it("removes the backup with the passkey alone", async () => {
  standAs("held");
  await openBackup();
  await settled(() => expect(page.text()).toContain(said.removeLine(BACKUP)));
  await confirm(said.remove);
  await settled(() => expect(page.text()).toContain(said.removed(BACKUP)));
  expect(player.identity.build.mock.lastCall![0]).toEqual([
    backupRemoveCall(REALMS_WALLET_ADDRESS, LAB_WALLET_STANDINGS.held.backup),
  ]);
});

it("offers no adding while no backup page is published", async () => {
  standAs("closed");
  await openBackup();
  await settled(() => expect(page.text()).toContain(said.closed));
  expect(page.button(said.choose)).toBeFalsy();
});

it.each([
  ["the wallet window", <PrizeWalletWindow onClose={() => {}} />, words.wallet.prizesGoHere],
  ["the deletion", <SettingsWindow opensAt="deletion" onClose={() => {}} />, words.accountDeletion.stays[0]],
])("says nothing of a backup in %s while no backup page is published", async (_window, window, shown) => {
  standAs("closed");
  page = await openWindowInTestPage(window);
  await settled(() => expect(page.text()).toContain(shown));
  await act(async () => {});
  expect(page.text()).not.toMatch(/backup/i);
});

it("ends an Ethereum payment without offering a backup while no backup page is published", async () => {
  standAs("closed");
  expect(await buy("evm")).toHaveBeenCalledOnce();
  expect(readStanding).toHaveBeenCalledOnce();
  expect(page.text()).not.toMatch(/backup/i);
});

it("never reads an unread standing as no backup", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  readStanding.mockRejectedValue(new Error("WALLET_STANDING_UNREAD"));
  await openBackup();
  await settled(() => expect(page.text()).toContain(words.wallet.walletUnread));
  expect(page.button(said.choose)).toBeFalsy();
});

it("warns of a backup taking control, and removing it is the way to stop it", async () => {
  standAs("taking");
  page = await openWindowInTestPage(<WalletAlert />);
  await confirm(said.removeNow);
  await settled(() => expect(player.identity.execute).toHaveBeenCalledOnce());
  expect(player.identity.build.mock.lastCall![0]).toEqual([
    backupRemoveCall(REALMS_WALLET_ADDRESS, LAB_WALLET_STANDINGS.held.backup),
  ]);
});

it("asks to update the wallet only when a new co-signer waits", async () => {
  standAs("update");
  page = await openWindowInTestPage(<WalletAlert />);
  await settled(() => expect(page.title()).toBe(words.wallet.update.title));
});

it("offers the Ethereum wallet that just paid as a backup, once, and takes no for an answer", async () => {
  standAs("open");
  const onDone = await buy("evm");
  await settled(() => expect(page.text()).toContain(said.offer(BACKUP)));
  expect(onDone).not.toHaveBeenCalled();
  await page.press(said.offerNo);
  expect(onDone).toHaveBeenCalledOnce();
  expect(useOpeningStore.getState().seen.has("backup-offer")).toBe(true);
});

it("collects at once under a headline banner, and keeps the backup offer for the next Ethereum payment", async () => {
  standAs("open");
  expect(await buy("evm", <HeadlineBanner />)).toHaveBeenCalledOnce();
  await page.close();
  await buy("evm");
  await settled(() => expect(page.text()).toContain(said.offer(BACKUP)));
});

it("offers nothing after a Solana payment, or to a player who has a backup", async () => {
  standAs("open");
  expect(await buy("solana")).toHaveBeenCalledOnce();
  await page.close();
  standAs("held");
  appQueryClient.clear();
  expect(await buy("evm")).toHaveBeenCalledOnce();
});
