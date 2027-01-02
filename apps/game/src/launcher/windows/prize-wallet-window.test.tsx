import { IdentityRequestError } from "@realms-world/identity";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("@realms-world/identity", async (original) => {
  const identity = await original<typeof import("@realms-world/identity")>();
  return { ...identity, gameRpId: () => identity.gameRpId("https://play.dev-realms.party") };
});

vi.mock("@/hooks/context/starknet-provider", () => ({
  get StarknetProvider() {
    return StandInStarknetProvider;
  },
}));
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { accountAnswers } from "@/shell/standing-prompts-fixture";
import { LAB_CONTROLLER_CLASS } from "@/shell/lab/lab-wallet";
import { linkWalletHref } from "@/shell/profile/settings-route";
import { shortAddress } from "@/ui/design-system/kit/address";
import { settled } from "@/testing/launcher-page";
import { REALMS_WALLET_ADDRESS, signInTestPlayer } from "@/testing/realms-wallet";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";
import { failureSentence } from "@/ui/modules/identity/identity-failures";
import { installWallet, StandInStarknetProvider } from "@/ui/modules/identity/test-wallet.test-support";

import { AddressedWindow } from "./addressed-window";
import { PrizeWalletWindow } from "./prize-wallet-window";

const OWN = "0x04a1000000000000000000000000000000000000000000000000000000009c2e";
const NEW_PASSKEY = expect.objectContaining({ credentialId: Buffer.from("passkey-1").toString("base64url") });
const WRONG_CODE = new IdentityRequestError(400, "INVALID_OTP");

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let player: ReturnType<typeof signInTestPlayer>;
const onClose = vi.fn();
const open = async (as: Parameters<typeof signInTestPlayer>[0]) => {
  player = signInTestPlayer(as);
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation(accountAnswers().add);
  page = await openWindowInTestPage(<PrizeWalletWindow onClose={onClose} />);
};
const typeCode = (code: string) => page.type(words.wallet.stepCode, code);

beforeEach(() => {
  vi.spyOn(identityClient, "gameRegistrationOptions").mockResolvedValue({
    rpId: "dev-realms.party",
    challenge: "AQID",
    id: "BAUG",
    userHandle: "BwgJ",
  });
  vi.spyOn(identityClient, "finishGameRegistration").mockImplementation(async ({ credentialId }) => ({ credentialId }));
  vi.spyOn(identityClient, "gameAccess").mockResolvedValue({ enabled: true, devices: [] });
});

afterEach(async () => {
  await page.close();
  player.leave();
  Reflect.deleteProperty(navigator, "clipboard");
  onClose.mockClear();
});

it("asks a player with no wallet where prizes go, and makes a Realms wallet with a passkey", async () => {
  await open({ linked: null, hasWallet: false });
  await settled(() => expect(page.button(words.wallet.createWallet)?.disabled).toBe(false));
  expect(page.text()).toContain(words.wallet.prizesQuestion);
  await page.press(words.wallet.createWallet);
  expect(player.device.create).toHaveBeenCalledOnce();
  const options = player.device.create.mock.calls[0]![0].publicKey;
  expect(options.rp.id).toBe("dev-realms.party");
  expect(options.challenge).toEqual(new Uint8Array([1, 2, 3]));
  expect(options.user.id).toEqual(new Uint8Array([7, 8, 9]));
  expect(identityClient.finishGameRegistration).toHaveBeenCalledWith(
    expect.objectContaining({ id: "BAUG", resident: true, clientDataJSON: "AQID" }),
  );
  expect(player.identity.create).toHaveBeenCalledWith({ passkey: NEW_PASSKEY });
  expect(onClose).toHaveBeenCalledOnce();
});

it("asks for the emailed code when the identity service wants one, and keeps the passkey already made", async () => {
  await open({ linked: null, hasWallet: false });
  await settled(() => expect(page.button(words.wallet.createWallet)?.disabled).toBe(false));
  player.identity.create.mockRejectedValueOnce(new IdentityRequestError(403, "CODE_REQUIRED"));
  await page.press(words.wallet.createWallet);
  expect(page.text()).toContain(words.wallet.codeSentTo);
  await typeCode("123456");
  expect(player.identity.create).toHaveBeenLastCalledWith({ passkey: NEW_PASSKEY, code: "123456" });
  expect(onClose).toHaveBeenCalledOnce();
});

it("links a player's own Starknet wallet with its signature and the emailed code", async () => {
  installWallet("argentX", { account: OWN });
  const link = vi.spyOn(identityClient, "linkWallet").mockResolvedValue(OWN);
  await open({ linked: null, hasWallet: false });
  await page.press(words.wallet.linkOwnWallet);
  await settled(() => expect(page.title()).toBe(words.wallet.chooseWallet));
  await settled(() => expect(page.button(words.wallet.ready)).toBeDefined());
  await page.press(words.wallet.ready);
  await settled(() => expect(page.text()).toContain(shortAddress(OWN)));
  await typeCode("123456");
  expect(link.mock.lastCall![0]).toMatchObject({ address: OWN, code: "123456" });
  expect(onClose).toHaveBeenCalledOnce();
});

it("offers migration only to recognised accounts and leaves unlink under the player's control", async () => {
  const visit = vi.spyOn(window, "open").mockReturnValue(null);
  await open({ linked: OWN, classHash: LAB_CONTROLLER_CLASS });
  await settled(() => expect(page.button(words.wallet.migrationSite)).toBeDefined());
  expect(visit).not.toHaveBeenCalled();
  expect(page.button(words.wallet.copyAddress)).toBeUndefined();
  await page.press(words.wallet.migrationSite);
  expect(visit).toHaveBeenCalledWith("https://controller.realms.party/", "_blank", "noopener,noreferrer");
  const unlink = vi.spyOn(identityClient, "unlinkWallet").mockRejectedValueOnce(WRONG_CODE).mockResolvedValue();
  expect(page.title()).toBe(words.wallet.controller);
  expect(page.text()).toContain(shortAddress(OWN));
  await page.press(words.wallet.unlink);
  await typeCode("482913");
  expect(page.text()).toContain(failureSentence("unlink", WRONG_CODE));
  expect(onClose).not.toHaveBeenCalled();
  await typeCode("111111");
  expect(unlink).toHaveBeenLastCalledWith("111111");
  expect(onClose).toHaveBeenCalledOnce();
});

it("requires a code for a replacement and copies only the new payout address, also after reopening", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  await open({ linked: OWN, classHash: LAB_CONTROLLER_CLASS, hasWallet: false });
  await settled(() => expect(page.button(words.wallet.migrationSite)).toBeDefined());
  await page.press(words.wallet.replace);
  await page.press(words.wallet.createWallet);
  expect(player.identity.create).not.toHaveBeenCalled();
  const session = useIdentitySessionStore.getState().session!;
  vi.mocked(identityClient.getSession).mockResolvedValue({
    ...session,
    user: { ...session.user, address: REALMS_WALLET_ADDRESS },
  });
  await typeCode("123456");
  expect(player.identity.create).toHaveBeenCalledWith({ passkey: NEW_PASSKEY, code: "123456" });
  await settled(() => expect(page.title()).toBe(words.wallet.controllerAssets));
  await page.press(words.wallet.copyAddress);
  expect(writeText).toHaveBeenCalledWith(REALMS_WALLET_ADDRESS);
  expect(page.button(words.wallet.migrate)).toBeDefined();
  await page.close();
  page = await openWindowInTestPage(<PrizeWalletWindow onClose={onClose} />);
  await settled(() => expect(page.button(words.wallet.controllerAssets)).toBeDefined());
  await page.press(words.wallet.controllerAssets);
  await page.press(words.wallet.copyAddress);
  expect(writeText.mock.calls).toEqual([[REALMS_WALLET_ADDRESS], [REALMS_WALLET_ADDRESS]]);
  const visit = vi.spyOn(window, "open").mockReturnValue(null);
  await page.press(words.wallet.migrate);
  expect(visit).toHaveBeenCalledWith("https://controller.realms.party/", "_blank", "noopener,noreferrer");
  await page.close();
  page = await openWindowInTestPage(<PrizeWalletWindow onClose={onClose} />);
  await settled(() => expect(page.title()).toBe(words.wallet.realmsWallet));
  expect(page.button(words.wallet.controllerAssets)).toBeUndefined();
});

it("names a linked Realms wallet by its one name, with its day's hold on a replacement", async () => {
  await open({ linked: REALMS_WALLET_ADDRESS });
  expect(page.title()).toBe(words.wallet.realmsWallet);
  expect(page.text()).toContain(words.wallet.newWalletPaidAfter(24));
});

it("offers only another wallet to replace a linked Realms wallet, and the Realms wallet to replace another", async () => {
  await open({ linked: REALMS_WALLET_ADDRESS });
  await page.press(words.wallet.replace);
  expect(page.button(words.wallet.linkOwnWallet)?.disabled).toBe(false);
  expect(page.text()).not.toContain(words.wallet.createWallet);
  await page.close();
  player.leave();
  await open({ linked: OWN, classHash: LAB_CONTROLLER_CLASS });
  await page.press(words.wallet.replace);
  await settled(() => expect(page.button(words.wallet.createWallet)?.disabled).toBe(false));
});

it("opens where a purchase sends a player to link a wallet, and takes them back to it once they have one", async () => {
  player = signInTestPlayer({ linked: null, hasWallet: false });
  let at = "";
  const Where = () => {
    const { pathname, search } = useLocation();
    useEffect(() => {
      at = `${pathname}${search}`;
    });
    return <AddressedWindow />;
  };
  page = await openWindowInTestPage(<Where />, linkWalletHref("/shop?chest=1"));
  await settled(() => expect(page.button(words.wallet.createWallet)?.disabled).toBe(false));
  await page.press(words.wallet.createWallet);
  expect(at).toBe("/shop?chest=1");
  expect(page.dialog()).toBeNull();
});

it("cancels a recovery under way from the wallet's own window, and offers no second one meanwhile", async () => {
  await open({ recovering: true });
  await settled(() => expect(page.button(words.wallet.cancelRecovery)?.disabled).toBe(false));
  expect(page.button(words.wallet.lostPasskey)).toBeUndefined();
  await page.press(words.wallet.cancelRecovery);
  await settled(() => expect(page.text()).toContain(words.wallet.feeSponsored));
  await page.press(words.wallet.cancelRecovery);
  await settled(() => expect(page.button(words.wallet.lostPasskey)?.disabled).toBe(false));
  expect(player.identity.build.mock.lastCall![0]).toEqual([
    { contractAddress: REALMS_WALLET_ADDRESS, entrypoint: "cancel_escape", calldata: [] },
  ]);
});

it("enables a game credential and revokes a listed device without replacing the wallet", async () => {
  const device = "0x123456789";
  const access = vi.mocked(identityClient.gameAccess);
  access.mockResolvedValue({ enabled: false, devices: [] });
  await open({ linked: REALMS_WALLET_ADDRESS });
  await settled(() => expect(page.button(words.wallet.enableGame)?.disabled).toBe(false));
  access.mockResolvedValue({ enabled: true, devices: [device] });
  await page.press(words.wallet.enableGame);
  const revoke = words.wallet.revokeGame(device.slice(-8));
  await settled(() => expect(page.button(revoke)?.disabled).toBe(false));
  expect(identityClient.finishGameRegistration).toHaveBeenCalledOnce();
  expect(player.identity.create).not.toHaveBeenCalled();
  access.mockResolvedValue({ enabled: true, devices: [] });
  await page.press(revoke);
  expect(access).toHaveBeenCalledWith(device);
  await settled(() => expect(page.button(revoke)).toBeUndefined());
});
