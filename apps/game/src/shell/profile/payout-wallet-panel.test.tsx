import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.hoisted(() => vi.stubGlobal("fetch", async () => new Response(null, { status: 401 })));

/** The wallet chunk's picker, standing in for a connected wallet that gives its SIWS proof. */
const PROOF = vi.hoisted(() => ({
  address: "0x4a1",
  chainId: "SN_MAIN" as const,
  domain: "realms.test",
  uri: "https://realms.test",
  signTypedData: async () => ["0x1", "0x2"],
}));
vi.mock("@/shell/value/wallet-actions", () => ({
  WalletPicker: ({ onProof }: { onProof: (proof: typeof PROOF) => void }) => (
    <button type="button" onClick={() => onProof(PROOF)}>
      Pick wallet
    </button>
  ),
}));

/** The app the client runs in; the web unless a test is about the iOS app. */
const app = vi.hoisted(() => ({ channel: "web" as "web" | "play" | "app-store" }));
vi.mock("@/runtime/distribution-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/runtime/distribution-channel")>()),
  distributionChannel: () => app.channel,
  opensThirdPartySignIn: () => app.channel !== "app-store",
}));

vi.mock("./realms-wallet-funds", () => ({ RealmsWalletFunds: () => <span>[funds]</span> }));
vi.mock("./realms-wallet-recovery", () => ({ RealmsWalletRecovery: () => <span>[recovery]</span> }));

const passkeys = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/ui/modules/identity/passkey", () => ({
  createPasskey: passkeys.create,
  signWithPasskey: vi.fn(),
  PasskeyUnavailableError: class PasskeyUnavailableError extends Error {},
}));

import type { SeasonRewardState } from "../value/season-reward-context";
import { SEASON_REWARD_WORDS, SHOP_WORDS, TRANSACTION, WALLET_WORDS } from "@/ui/design-system/kit/words";
import { formatDate, formatDuration } from "@bibliothecadao/types";
import { shortAddress } from "@/ui/design-system/kit/address";

let identityClient: typeof import("@/hooks/context/identity-session").identityClient;
let useIdentitySessionStore: typeof import("@/hooks/context/identity-session").useIdentitySessionStore;
let noteDefaultWallet: typeof import("@/hooks/context/default-wallet").noteDefaultWallet;
let IdentityRequestError: typeof import("@realms-world/identity").IdentityRequestError;
let PayoutWalletPanel: typeof import("./payout-wallet-panel").PayoutWalletPanel;

beforeEach(async () => {
  vi.resetModules();
  ({ identityClient, useIdentitySessionStore } = await import("@/hooks/context/identity-session"));
  ({ noteDefaultWallet } = await import("@/hooks/context/default-wallet"));
  ({ IdentityRequestError } = await import("@realms-world/identity"));
  ({ PayoutWalletPanel } = await import("./payout-wallet-panel"));
  vi.spyOn(identityClient, "getSession").mockImplementation(async () => useIdentitySessionStore.getState().session);
});

const mounted: (() => Promise<void>)[] = [];

const mount = async (
  wallet: Parameters<typeof PayoutWalletPanel>[0]["wallet"],
  onChanged = () => {},
  reward: SeasonRewardState | null = null,
) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <PayoutWalletPanel wallet={wallet} email="you@mail.test" reward={reward} onChanged={onChanged} />
      </QueryClientProvider>,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
};

const press = async (container: HTMLElement, word: string) =>
  act(async () => [...container.querySelectorAll("button")].find((button) => button.textContent === word)!.click());

const typeCode = async (container: HTMLElement, code: string) => {
  const input = container.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, code);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount();
  vi.restoreAllMocks();
  app.channel = "web";
});

it("shows a linked wallet, the co-signer's hold on a replacement, and a player with none the two ways to one: make or link", async () => {
  const linked = await mount("0x04a1000000000000000000000000000000000000000000000000000000009c2e");
  expect(linked.textContent).toContain("0x04a1…9c2e");
  expect(linked.textContent).toContain(WALLET_WORDS.prizesGoHere);
  // Linking is the wallet and the emailed code, and nothing after them.
  expect([...linked.querySelectorAll("ol > li")].map((step) => step.textContent)).toEqual(["Wallet", "Email code"]);
  // The hours come from the co-signer's own constant (packages/value-ledger/src/payout-wallet.ts).
  expect(linked.textContent).toContain(WALLET_WORDS.newWalletPaidAfter(24));
  const order = [
    "0x04a1…9c2e",
    WALLET_WORDS.prizesGoHere,
    WALLET_WORDS.replace,
    WALLET_WORDS.unlink,
    WALLET_WORDS.newWalletPaidAfter(24),
  ];
  const at = order.map((word) => linked.textContent!.indexOf(word));
  expect(at.every((index) => index >= 0)).toBe(true);
  expect(at).toEqual([...at].sort((a, b) => a - b));

  // No wallet: make one with a passkey, or link one; the old way out to Ready's sign-up is gone.
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: "0x7", name: "Ysolde", email: "you@mail.test" },
    },
  });
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(null);
  const none = await mount(null);
  expect(none.textContent).toContain(WALLET_WORDS.createWallet);
  expect(none.textContent).toContain(WALLET_WORDS.haveOne);
  expect(none.textContent).toContain(WALLET_WORDS.haveOneLine);
  expect(none.textContent).not.toContain("I need one");
});

it("copies the linked wallet's full address from its card, beside Ready, and says when it could not", async () => {
  const address = "0x04a1000000000000000000000000000000000000000000000000000000009c2e";
  const writeText = vi.fn(async (_text: string) => {});
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
  try {
    const linked = await mount(address);
    const card = linked.querySelector("[data-copy-address]")!.parentElement!.parentElement!;
    expect(card.textContent).toBe(`${shortAddress(address)}${WALLET_WORDS.canReceive}`);
    const button = () => linked.querySelector<HTMLButtonElement>("[data-copy-address]")!;
    expect(button().getAttribute("aria-label")).toBe(WALLET_WORDS.copyAddress);

    await act(async () => button().click());
    expect(writeText.mock.calls).toEqual([[address]]);
    expect(button().getAttribute("aria-label")).toBe(SHOP_WORDS.copied);

    writeText.mockRejectedValueOnce(new Error("denied"));
    await act(async () => button().click());
    expect(linked.textContent).toContain(WALLET_WORDS.copyAddressFailed);
  } finally {
    Reflect.deleteProperty(navigator, "clipboard");
  }
});

it("unlinks only with the emailed code, and names a wrong code", async () => {
  const sent = vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue({ success: true, expires_at: 0 });
  const unlink = vi
    .spyOn(identityClient, "unlinkWallet")
    .mockRejectedValueOnce(new IdentityRequestError(400, "INVALID_OTP"))
    .mockResolvedValueOnce(undefined);
  const onChanged = vi.fn();
  const panel = await mount("0x4a1", onChanged);

  await press(panel, "Unlink");
  expect(sent).toHaveBeenCalledWith("you@mail.test");
  expect(panel.textContent).toContain("Code sent to you@mail.test");

  await typeCode(panel, "482913");
  expect(unlink).toHaveBeenLastCalledWith("482913");
  expect(panel.textContent).toContain("Wrong code.");
  expect(onChanged).not.toHaveBeenCalled();

  await typeCode(panel, "111111");
  expect(unlink).toHaveBeenLastCalledWith("111111");
  expect(onChanged).toHaveBeenCalledOnce();
});

it("links a wallet with its SIWS proof and the emailed code, through the services' identity client", async () => {
  vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue({ success: true, expires_at: 0 });
  const link = vi.spyOn(identityClient, "linkWallet").mockResolvedValue({ address: "0x4a1" });
  const onChanged = vi.fn();
  const panel = await mount(null, onChanged);

  await act(async () =>
    [...panel.querySelectorAll("button")].find((button) => button.textContent?.includes(WALLET_WORDS.haveOne))!.click(),
  );
  const pick = await vi.waitFor(() => screenButton(panel, "Pick wallet"));
  await act(async () => pick.click());
  expect(panel.textContent).toContain("Code sent to you@mail.test");
  await typeCode(panel, "123456");
  expect(link).toHaveBeenCalledWith({ ...PROOF, code: "123456" });
  expect(onChanged).toHaveBeenCalledOnce();
});

const screenButton = (container: HTMLElement, word: string) => {
  const button = [...container.querySelectorAll("button")].find((candidate) => candidate.textContent === word);
  if (!button) throw new Error(`No ${word} button yet`);
  return button;
};

it("offers no wallet to link inside the iOS app, where none can open: the Realms wallet is the way to one", async () => {
  app.channel = "app-store";
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: "0x7", name: "Ysolde", email: "you@mail.test" },
    },
  });
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(null);
  const none = await mount(null);
  expect(none.textContent).toContain(WALLET_WORDS.createWallet);
  expect(none.textContent).not.toContain(WALLET_WORDS.haveOne);
});

it("creates a default passkey wallet, asks for an emailed code when required, and reports passkey cancellation", async () => {
  const createdWallet = {
    address: "0x6c3d70a2d9197da8e24ee33ec8e26b00faccfaafe0fa9bd0003c0eb11397b4f",
    credentialId: "cred",
    publicKeyX: "0x1",
    origin: "https://realms.test",
    rpId: "realms.test",
  };
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: "0x7", name: "Ysolde", email: "you@mail.test" },
    },
  });
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(null);
  vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue({ success: true, expires_at: 300 });
  passkeys.create.mockResolvedValueOnce({ credentialId: "cred", publicKey: "spki" });
  const create = vi
    .spyOn(identityClient, "createDefaultWallet")
    .mockRejectedValueOnce(new IdentityRequestError(403, "CODE_REQUIRED"))
    .mockResolvedValueOnce(createdWallet);
  const onChanged = vi.fn();
  const panel = await mount(null, onChanged);

  await press(panel, WALLET_WORDS.createWallet);
  expect(panel.textContent).toContain(WALLET_WORDS.codeSentTo);
  await typeCode(panel, "123456");
  expect(create).toHaveBeenLastCalledWith({ passkey: { credentialId: "cred", publicKey: "spki" }, code: "123456" });
  expect(onChanged).toHaveBeenCalledOnce();

  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s2", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u2" },
      user: { id: "u2", realmsId: "0x8", name: "Ysolde", email: "you@mail.test" },
    },
  });
  passkeys.create.mockRejectedValueOnce(new DOMException("cancelled", "NotAllowedError"));
  const retryPanel = await mount(null);
  await press(retryPanel, WALLET_WORDS.createWallet);
  expect(retryPanel.textContent).toContain("Passkey");
});

const WAITING_REWARD: SeasonRewardState = {
  status: "waiting",
  seasonKey: "0x1:3",
  seasonTitle: "Season 1",
  aspect: 1,
  aspectLabel: "Luminary",
  lords: 30_900n * 10n ** 18n,
  deadline: Math.floor(Date.now() / 1000) + 5 * 86_400,
  secondsLeft: 5 * 86_400,
  urgent: false,
};

const signInWithoutPayout = (starknetWallet: string | null) => {
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: "0x7", name: "Ysolde", email: "you@mail.test", starknetWallet },
    },
  });
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(null);
};

const buttonWords = (container: HTMLElement) =>
  [...container.querySelectorAll("button")].map((button) => button.textContent ?? "");

it("leads with Create my wallet only while a reward waits for a player with no Starknet wallet", async () => {
  signInWithoutPayout(null);
  const idle = buttonWords(await mount(null));
  expect(idle.findIndex((word) => word.includes(WALLET_WORDS.haveOne))).toBeLessThan(
    idle.indexOf(WALLET_WORDS.createWallet),
  );
  const collecting = buttonWords(await mount(null, () => {}, WAITING_REWARD));
  expect(collecting.indexOf(WALLET_WORDS.createWallet)).toBeLessThan(
    collecting.findIndex((word) => word.includes(WALLET_WORDS.haveOne)),
  );
});

it("pays a reward to the Starknet wallet that paid, with the emailed code and no new wallet", async () => {
  signInWithoutPayout("0x05b2000000000000000000000000000000000000000000000000000000007e41");
  vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue({ success: true, expires_at: 300 });
  const receive = vi.spyOn(identityClient, "receiveOnStarknetWallet").mockResolvedValue({ address: "0x5b2" });
  const create = vi.spyOn(identityClient, "createDefaultWallet");
  const onChanged = vi.fn();
  const panel = await mount(null, onChanged, WAITING_REWARD);
  const words = buttonWords(panel);
  expect(words[words.findIndex((word) => word.includes("0x05b2…7e41")) + 1]).toBe(WALLET_WORDS.receiveHere);
  expect(words).not.toContain(WALLET_WORDS.createWallet);

  await press(panel, WALLET_WORDS.receiveHere);
  expect(panel.textContent).toContain(WALLET_WORDS.codeSentTo);
  await typeCode(panel, "123456");
  expect(receive).toHaveBeenCalledWith("123456");
  expect(create).not.toHaveBeenCalled();
  expect(onChanged).toHaveBeenCalledOnce();
});

it("renders waiting, queued, and paid season reward banners inside the existing payout wallet panel", async () => {
  const wallet = "0x04a1000000000000000000000000000000000000000000000000000000009c2e";
  const deadline = Math.floor(Date.now() / 1000) + 5 * 86_400;
  const waitingReward: SeasonRewardState = {
    status: "waiting",
    seasonKey: "0x1:3",
    seasonTitle: "Season 1",
    aspect: 1,
    aspectLabel: "Luminary",
    lords: 1_420n * 10n ** 18n + 10n ** 17n * 5n,
    deadline,
    secondsLeft: 5 * 86_400,
    urgent: false,
  };
  const waiting = await mount(null, () => {}, waitingReward);
  expect(waiting.querySelector('[data-reward-banner="waiting"]')?.textContent).toContain(
    SEASON_REWARD_WORDS.waitingBadge("1,420.5"),
  );
  expect(waiting.textContent).toContain(formatDuration(5 * 86_400));
  expect(waiting.textContent).toContain(SEASON_REWARD_WORDS.waitingPanelNote("1,420.5", formatDate(deadline)));
  expect(waiting.querySelector('[data-reward-banner="waiting"]')?.textContent).toContain(
    WALLET_WORDS.newWalletWaits(24),
  );

  const sendingReward: SeasonRewardState = {
    status: "sending",
    seasonKey: "0x1:3",
    seasonTitle: "Season 1",
    aspect: 1,
    aspectLabel: "Luminary",
    lords: 1_420n * 10n ** 18n + 10n ** 17n * 5n,
    wallet,
    deadline,
    secondsLeft: 5 * 86_400,
    urgent: false,
  };
  const sending = await mount(wallet, () => {}, sendingReward);
  expect(sending.querySelector('[data-reward-banner="sending"]')?.textContent).toContain(
    SEASON_REWARD_WORDS.sendingTitle,
  );
  expect(sending.textContent).toContain(SEASON_REWARD_WORDS.sendingBody("1,420.5", shortAddress(wallet)));

  const paidReward: SeasonRewardState = {
    status: "paid",
    seasonKey: "0x1:3",
    seasonTitle: "Season 1",
    aspect: 1,
    aspectLabel: "Luminary",
    lords: 1_420n * 10n ** 18n + 10n ** 17n * 5n,
    wallet,
    transactionUrl: "https://voyager.online/tx/0xabc",
  };
  const paid = await mount(wallet, () => {}, paidReward);
  expect(paid.querySelector('[data-reward-banner="paid"]')?.textContent).toContain(
    SEASON_REWARD_WORDS.paidTitle("1,420.5"),
  );
  expect(paid.textContent).toContain(SEASON_REWARD_WORDS.paidChip);
  expect(paid.textContent).toContain(TRANSACTION);
});

it("lays a Realms wallet out as the owner picked: card, prizes, funds, Replace and Unlink, lost passkey, the one-line note", async () => {
  const realmsWallet = "0x04a1000000000000000000000000000000000000000000000000000000009c2e";
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: "0x7", name: "Ysolde", email: "you@mail.test" },
    },
  });
  noteDefaultWallet("0x7", {
    address: realmsWallet,
    credentialId: "c",
    publicKeyX: "0x1",
    origin: "https://realms.test",
    rpId: "realms.test",
  });
  const panel = await mount(realmsWallet);
  const order = [
    WALLET_WORDS.realmsWallet,
    WALLET_WORDS.prizesGoHere,
    "[funds]",
    WALLET_WORDS.replace,
    WALLET_WORDS.unlink,
    "[recovery]",
    WALLET_WORDS.newWalletPaidAfter(24),
  ];
  const at = order.map((word) => panel.textContent!.indexOf(word));
  expect(at.every((index) => index >= 0)).toBe(true);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  expect(panel.textContent).not.toContain(WALLET_WORDS.newWalletWaits(24));
});
