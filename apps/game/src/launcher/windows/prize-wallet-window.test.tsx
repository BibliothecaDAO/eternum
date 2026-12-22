import { IdentityRequestError } from "@realms-world/identity";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

const app = vi.hoisted(() => ({ opensThirdParty: true }));
vi.mock("@/runtime/distribution-channel", async (actual) => ({
  ...(await actual<typeof import("@/runtime/distribution-channel")>()),
  opensThirdPartySignIn: () => app.opensThirdParty,
}));
const PROOF = vi.hoisted(() => ({
  address: "0x4a1",
  chainId: "SN_MAIN" as const,
  domain: "realms.test",
  uri: "https://realms.test",
  signTypedData: async () => ["0x1", "0x2"],
}));
vi.mock("@/ui/modules/identity/wallet-proof", async (actual) => ({
  ...(await actual<typeof import("@/ui/modules/identity/wallet-proof")>()),
  walletProofForAccount: async () => PROOF,
}));
vi.mock("@/hooks/context/starknet-provider", () => ({
  get StarknetProvider() {
    return StandInStarknetProvider;
  },
}));
const passkeys = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/ui/modules/identity/passkey", async (actual) => ({
  ...(await actual<typeof import("@/ui/modules/identity/passkey")>()),
  createPasskey: passkeys.create,
}));

import { identityClient } from "@/hooks/context/identity-session";
import { linkWalletHref } from "@/shell/profile/settings-route";
import { shortAddress } from "@/ui/design-system/kit/address";
import { settled } from "@/testing/launcher-page";
import { words } from "@/ui/design-system/kit/words";
import { failureSentence } from "@/ui/modules/identity/identity-failures";
import { installWallet, StandInStarknetProvider } from "@/ui/modules/identity/test-wallet.test-support";

import { AddressedWindow } from "./addressed-window";
import { PrizeWalletWindow } from "./prize-wallet-window";
import { signInWithWallet, WALLET } from "./wallet.test-support";
import { openWindowInTestPage } from "./window.test-support";

const OWN = "0x04a1000000000000000000000000000000000000000000000000000000009c2e";
const PASSKEY = {
  credentialId: "cred",
  publicKey: "BGsX0fLhLEJH-Lzm5WOkQPJ3A32BLeszoPShOUXYmMKWT-NC4v4af5uO5-tKfA-eFivOM1drMV7Oy7ZAaDe_UfU",
};
const WRONG_CODE = new IdentityRequestError(400, "INVALID_OTP");

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;
let restoreReads: () => void;
const onClose = vi.fn();
const open = async (player: Parameters<typeof signInWithWallet>[0]) => {
  restoreReads = signInWithWallet(player);
  page = await openWindowInTestPage(<PrizeWalletWindow onClose={onClose} />);
};
const typeCode = (code: string) => page.type(words.wallet.stepCode, code);

afterEach(async () => {
  await page.close();
  restoreReads();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  onClose.mockClear();
  app.opensThirdParty = true;
});

it("asks a player with no wallet where prizes go, and makes a Realms wallet with a passkey", async () => {
  await open({ linked: null, hasWallet: false });
  await settled(() => expect(page.button(words.wallet.createWallet)?.disabled).toBe(false));
  expect(page.text()).toContain(words.wallet.prizesQuestion);
  passkeys.create.mockResolvedValue(PASSKEY);
  await page.press(words.wallet.createWallet);
  expect(identityClient.createDefaultWallet).toHaveBeenCalledWith({ passkey: PASSKEY });
  expect(onClose).toHaveBeenCalledOnce();
});

it("asks for the emailed code when the identity service wants one, and keeps the passkey already made", async () => {
  await open({ linked: null, hasWallet: false });
  await settled(() => expect(page.button(words.wallet.createWallet)?.disabled).toBe(false));
  passkeys.create.mockResolvedValue(PASSKEY);
  vi.mocked(identityClient.createDefaultWallet).mockRejectedValueOnce(new IdentityRequestError(403, "CODE_REQUIRED"));
  await page.press(words.wallet.createWallet);
  expect(page.text()).toContain(words.wallet.codeSentTo);
  await typeCode("123456");
  expect(identityClient.createDefaultWallet).toHaveBeenLastCalledWith({ passkey: PASSKEY, code: "123456" });
  expect(onClose).toHaveBeenCalledOnce();
});

it("links a player's own Starknet wallet with its signature and the emailed code", async () => {
  installWallet("argentX", { account: PROOF.address });
  const link = vi.spyOn(identityClient, "linkWallet").mockResolvedValue(PROOF.address);
  await open({ linked: null, hasWallet: false });
  await page.press(words.wallet.linkOwnWallet);
  await settled(() => expect(page.title()).toBe(words.wallet.chooseWallet));
  await settled(() => expect(page.button(words.wallet.ready)).toBeDefined());
  await page.press(words.wallet.ready);
  await settled(() => expect(page.text()).toContain(shortAddress(PROOF.address)));
  await typeCode("123456");
  expect(link).toHaveBeenCalledWith({ ...PROOF, code: "123456" });
  expect(onClose).toHaveBeenCalledOnce();
});

it("offers only the Realms wallet where no other wallet can open", async () => {
  app.opensThirdParty = false;
  await open({ linked: null, hasWallet: false });
  expect(page.button(words.wallet.createWallet)).toBeDefined();
  expect(page.button(words.wallet.linkOwnWallet)).toBeUndefined();
});

it("unlinks a wallet only with the emailed code, and names a wrong one", async () => {
  await open({ linked: OWN });
  const unlink = vi.spyOn(identityClient, "unlinkWallet").mockRejectedValueOnce(WRONG_CODE).mockResolvedValue();
  expect(page.title()).toBe(words.wallet.starknetWallet);
  expect(page.text()).toContain(shortAddress(OWN));
  await page.press(words.wallet.unlink);
  await typeCode("482913");
  expect(page.text()).toContain(failureSentence("unlink", WRONG_CODE));
  expect(onClose).not.toHaveBeenCalled();
  await typeCode("111111");
  expect(unlink).toHaveBeenLastCalledWith("111111");
  expect(onClose).toHaveBeenCalledOnce();
});

it("names a linked Realms wallet by its one name, with its day's hold on a replacement", async () => {
  await open({ linked: WALLET.address });
  expect(page.title()).toBe(words.wallet.realmsWallet);
  expect(page.text()).toContain(words.wallet.newWalletPaidAfter(24));
});

it("opens where a purchase sends a player to link a wallet, and takes them back to it once they have one", async () => {
  restoreReads = signInWithWallet({ linked: null, hasWallet: false });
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
  passkeys.create.mockResolvedValue(PASSKEY);
  await page.press(words.wallet.createWallet);
  expect(at).toBe("/shop?chest=1");
  expect(page.dialog()).toBeNull();
});
