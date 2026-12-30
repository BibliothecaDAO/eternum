import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { readWalletEscapeAgain } from "@/hooks/context/wallet-escape";
import { LAB_WALLET_STANDINGS } from "@/shell/lab/app-lab-fixtures";
import { answerWalletReads } from "@/shell/lab/lab-wallet";
import { settled } from "@/testing/launcher-page";
import { REALMS_WALLET_ADDRESS, signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { failureSentence } from "@/ui/modules/identity/identity-failures";

import { WalletAlert } from "./wallet-alert";
import { WalletRecoveryWindow } from "./wallet-recovery-window";

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let player: ReturnType<typeof signInTestPlayer>;

afterEach(async () => {
  await page.close();
  player.leave();
});

it("warns the owner of a standing recovery until their passkey cancels it, at no fee", async () => {
  player = signInTestPlayer({ recovering: true });
  page = await openWindowInTestPage(<WalletAlert />);
  await settled(() => expect(page.button(words.wallet.cancelRecovery)?.disabled).toBe(false));
  expect(page.text()).toContain(words.wallet.feeSponsored);
  await page.press(words.wallet.cancelRecovery);
  expect(player.identity.build.mock.lastCall![0]).toEqual([
    { contractAddress: REALMS_WALLET_ADDRESS, entrypoint: "cancel_escape", calldata: [] },
  ]);
  await settled(() => expect(page.dialog()).toBeNull());
});

it("warns of a recovery found after the owner closed the wallet's update", async () => {
  player = signInTestPlayer();
  vi.spyOn(identityClient, "readWalletStanding").mockResolvedValue(LAB_WALLET_STANDINGS.update);
  page = await openWindowInTestPage(<WalletAlert />);
  await settled(() => expect(page.title()).toBe(words.wallet.update.title));
  await page.press(words.close);
  expect(page.dialog()).toBeNull();
  const restoreReads = answerWalletReads(true);
  await act(() => readWalletEscapeAgain(REALMS_WALLET_ADDRESS));
  await settled(() => expect(page.title()).toBe(words.wallet.realmsWallet));
  await settled(() => expect(page.button(words.wallet.cancelRecovery)?.disabled).toBe(false));
  await page.press(words.wallet.cancelRecovery);
  await settled(() => expect(page.dialog()).toBeNull());
  restoreReads();
});

it("warns in a browser that was signed out, and stays shut once closed", async () => {
  player = signInTestPlayer({ recovering: true });
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
  page = await openWindowInTestPage(<WalletAlert />);
  await settled(() => expect(page.title()).toBe(words.wallet.realmsWallet));
  await page.press(words.close);
  expect(page.dialog()).toBeNull();
});

const openRecovery = async (holdsPasskey: boolean) => {
  player = signInTestPlayer({ holdsPasskey });
  const onClose = vi.fn();
  page = await openWindowInTestPage(<WalletRecoveryWindow onClose={onClose} />);
  await page.press(words.wallet.makeNewPasskey);
  return onClose;
};

it("starts a recovery with a new passkey and the emailed code", async () => {
  const onClose = await openRecovery(false);
  await settled(() => expect(page.field(words.wallet.stepCode)?.disabled).toBe(false));
  await page.type(words.wallet.stepCode, "123456");
  await settled(() => expect(onClose).toHaveBeenCalledOnce());
  const [{ passkey, code }] = player.identity.recover.mock.lastCall!;
  expect(code).toBe("123456");
  expect(passkey.credentialId).toBe(Buffer.from("passkey-1").toString("base64url"));
});

it("tells a device that still holds the passkey, and starts nothing", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await openRecovery(true);
  const held = failureSentence("recover", new DOMException("held", "InvalidStateError"));
  expect(page.dialog()!.querySelector('[role="alert"]')?.textContent).toContain(held);
  expect(page.field(words.wallet.stepCode)).toBeNull();
  expect(player.identity.recover).not.toHaveBeenCalled();
});
