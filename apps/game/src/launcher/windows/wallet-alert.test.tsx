import { afterEach, expect, it, vi } from "vitest";

const passkeys = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/ui/modules/identity/passkey", async (actual) => ({
  ...(await actual<typeof import("@/ui/modules/identity/passkey")>()),
  createPasskey: passkeys.create,
  signWithPasskey: async () => ["0x1"],
}));

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";

import { WalletAlert } from "./wallet-alert";
import { signInWithWallet, WALLET } from "./wallet.test-support";
import { WalletRecoveryWindow } from "./wallet-recovery-window";
import { openWindowInTestPage } from "./window.test-support";

const PASSKEY = { credentialId: "new-passkey", publicKey: "spki" };

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let restoreReads: () => void;

afterEach(async () => {
  await page.close();
  restoreReads();
  vi.restoreAllMocks();
  localStorage.clear();
});

it("warns the owner of a standing recovery until their passkey cancels it, at no fee", async () => {
  restoreReads = signInWithWallet({ recovering: true });
  page = await openWindowInTestPage(<WalletAlert />);
  await settled(() => expect(page.button(words.wallet.cancelRecovery)?.disabled).toBe(false));
  expect(page.text()).toContain(words.wallet.feeSponsored);
  await page.press(words.wallet.cancelRecovery);
  expect(vi.mocked(identityClient.buildDefaultWalletCall).mock.lastCall![0]).toEqual([
    { contractAddress: WALLET.address, entrypoint: "cancel_escape", calldata: [] },
  ]);
  await settled(() => expect(page.dialog()).toBeNull());
});

it("warns in a browser that was signed out, and stays shut once closed", async () => {
  restoreReads = signInWithWallet({ recovering: true });
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  page = await openWindowInTestPage(<WalletAlert />);
  await settled(() => expect(page.title()).toBe(words.wallet.realmsWallet));
  await page.press(words.close);
  expect(page.dialog()).toBeNull();
});

it("starts a recovery with a new passkey and the emailed code, never replacing the passkey a device still holds", async () => {
  restoreReads = signInWithWallet();
  const onClose = vi.fn();
  page = await openWindowInTestPage(<WalletRecoveryWindow onClose={onClose} />);
  passkeys.create.mockRejectedValueOnce(new DOMException("exists", "InvalidStateError")).mockResolvedValue(PASSKEY);
  await page.press(words.wallet.makeNewPasskey);
  expect(passkeys.create).toHaveBeenLastCalledWith(
    expect.objectContaining({ email: "you@mail.test", name: "Ysolde" }),
    WALLET.credentialId,
  );
  expect(page.dialog()!.querySelector('[role="alert"]')).not.toBeNull();
  await page.press(words.wallet.makeNewPasskey);
  await page.type(words.wallet.stepCode, "123456");
  expect(identityClient.startWalletRecovery).toHaveBeenCalledWith({ passkey: PASSKEY, code: "123456" });
  await settled(() => expect(onClose).toHaveBeenCalledOnce());
});
