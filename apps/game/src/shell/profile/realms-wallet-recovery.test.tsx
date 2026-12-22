import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

vi.hoisted(() => vi.stubGlobal("fetch", async () => new Response(null, { status: 401 })));
const chain = vi.hoisted(() => ({ answers: [] as string[][], wait: vi.fn(async () => ({})) }));
vi.mock("@/runtime/l2-rpc", async (actual) => ({
  ...(await actual<typeof import("@/runtime/l2-rpc")>()),
  l2Provider: () => ({
    // The wallet's escape from the queue a test sets; every other read (the ledger's token, a balance) is zero.
    callContract: async ({ entrypoint }: { entrypoint: string }) =>
      entrypoint === "get_escape_and_status" ? (chain.answers.shift() ?? ["0x0", "0x0", "0x1", "0x0"]) : ["0x0", "0x0"],
    waitForTransaction: chain.wait,
  }),
}));
const signs = vi.hoisted(() => [] as { owner: string; calls: unknown[] }[]);
vi.mock("@/shell/value/wallet-actions", () => ({
  WalletSign: (props: { owner: string; calls: unknown[]; onLanded: () => void }) => {
    signs.push(props);
    return (
      <button type="button" onClick={props.onLanded}>
        Confirm with your passkey
      </button>
    );
  },
  WalletPicker: () => null,
}));
const passkeys = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@/ui/modules/identity/passkey", () => ({
  createPasskey: passkeys.create,
  signWithPasskey: vi.fn(),
  PasskeyUnavailableError: class PasskeyUnavailableError extends Error {},
}));

import { formatDate } from "@bibliothecadao/types";
import { forgetRememberedWallet, noteDefaultWallet } from "@/hooks/context/default-wallet";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { appQueryClient } from "@/runtime/query-client";
import { WalletRecoveryNotice } from "@/shell/value/wallet-recovery-notice";
import { NewsHeadlineBanner } from "@/ui/features/news-headlines/news-headline-banner";

import { PayoutWalletPanel } from "./payout-wallet-panel";
import { RealmsWalletRecovery } from "./realms-wallet-recovery";
import { words } from "@/ui/design-system/kit/words";

const WALLET = {
  address: "0x6c3d70a2d9197da8e24ee33ec8e26b00faccfaafe0fa9bd0003c0eb11397b4f",
  credentialId: "old-passkey",
  publicKeyX: "0x1",
  origin: "https://realms.test",
  rpId: "realms.test",
};
/** get_escape_and_status's answer: ready_at, escape type (2: owner), new signer (some), then the status. */
const escapeAnswer = (status: number, readyAt = 1_900_000_000) => [
  `0x${readyAt.toString(16)}`,
  "0x2",
  "0x0",
  "0x4",
  "0x99",
  `0x${status.toString(16)}`,
];
const NO_ESCAPE = ["0x0", "0x0", "0x1", "0x0"];

const mounted: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount();
  signs.length = 0;
  chain.answers = [];
  vi.restoreAllMocks();
  appQueryClient.clear();
  localStorage.clear();
  useIdentitySessionStore.setState({ status: "anonymous", session: null });
});
const render = async (node: React.ReactNode) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        {node}
      </QueryClientProvider>,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
};
const settled = (check: () => void) =>
  vi.waitFor(async () => {
    await act(async () => {});
    check();
  });
const press = async (container: HTMLElement, word: string) => {
  const button = () => [...container.querySelectorAll("button")].find((each) => each.textContent === word);
  await settled(() => expect(button()).toBeDefined());
  await act(async () => button()!.click());
};
const signedIn = (realmsId: string) => {
  vi.spyOn(identityClient, "getSession").mockImplementation(async () => useIdentitySessionStore.getState().session);
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId, name: "Ysolde", email: "you@mail.test", address: WALLET.address },
    },
  });
};

it("offers the way in for a lost passkey while no recovery stands", async () => {
  chain.answers = [NO_ESCAPE];
  const onRecover = vi.fn();
  const view = await render(<RealmsWalletRecovery address={WALLET.address} onRecover={onRecover} />);
  await press(view, words.wallet.lostPasskey);
  expect(onRecover).toHaveBeenCalledOnce();
});

it("offers no second recovery while one stands", async () => {
  chain.answers = [escapeAnswer(1)];
  const view = await render(<RealmsWalletRecovery address={WALLET.address} onRecover={vi.fn()} />);
  await settled(() => expect(appQueryClient.isFetching()).toBe(0));
  expect(chain.answers).toEqual([]);
  await settled(() => expect(view.textContent).toBe(""));
});

const REMEMBERED = "realms.default-wallet";
const UNDER_WAY = words.wallet.recoveryUnderWay(formatDate(1_900_000_000));
const cancelFrom = async (view: HTMLElement) => {
  await press(view, words.wallet.cancelRecovery);
  await settled(() =>
    expect(signs.at(-1)).toMatchObject({
      owner: WALLET.address,
      calls: [{ contractAddress: WALLET.address, entrypoint: "cancel_escape", calldata: [] }],
    }),
  );
  await press(view, words.wallet.confirmPasskey);
};

it.each([
  ["on the app's pages", () => <WalletRecoveryNotice />],
  [
    "over the map",
    () => (
      <NewsHeadlineBanner headline={null}>
        <WalletRecoveryNotice />
      </NewsHeadlineBanner>
    ),
  ],
])("keeps a recovery's notice %s, with its day, until the owner's passkey cancels it", async (_, surface) => {
  signedIn("0x23");
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(WALLET);
  noteDefaultWallet("0x23", WALLET);
  chain.answers = [escapeAnswer(1), NO_ESCAPE];
  const view = await render(surface());
  await settled(() => expect(view.textContent).toBe(UNDER_WAY + words.wallet.cancelRecovery));
  await cancelFrom(view);
  await settled(() => expect(view.textContent).toBe(""));
});

it("keeps the notice and its cancel in a browser that was signed out, until the account is deleted there", async () => {
  localStorage.setItem(REMEMBERED, JSON.stringify(WALLET));
  chain.answers = [escapeAnswer(2), NO_ESCAPE];
  const view = await render(<WalletRecoveryNotice />);
  await settled(() => expect(view.textContent).toContain(UNDER_WAY));
  await cancelFrom(view);
  await settled(() => expect(view.textContent).toBe(""));
  forgetRememberedWallet();
  appQueryClient.clear();
  chain.answers = [escapeAnswer(2)];
  expect((await render(<WalletRecoveryNotice />)).textContent).toBe("");
  expect(chain.answers).toHaveLength(1);
});

it("recovers from the payout panel: a new passkey on this device, then the emailed code, then under way", async () => {
  signedIn("0x21");
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(WALLET);
  vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue({ success: true, expires_at: 0 });
  const start = vi.spyOn(identityClient, "startWalletRecovery").mockResolvedValue("0xescape");
  passkeys.create.mockResolvedValue({ credentialId: "new-passkey", publicKey: "spki" });
  chain.answers = [NO_ESCAPE];
  const changed = vi.fn();
  const panel = await render(<PayoutWalletPanel wallet={WALLET.address} email="you@mail.test" onChanged={changed} />);
  await press(panel, words.wallet.lostPasskey);
  await settled(() => expect(panel.textContent).toContain("In 7 days it takes over your Realms wallet"));
  await press(panel, words.wallet.makeNewPasskey);
  // The passkey that owns the wallet is excluded: a device still holding it is told, not overwritten.
  await settled(() =>
    expect(passkeys.create).toHaveBeenCalledWith(
      { realmsId: "0x21", email: "you@mail.test", name: "Ysolde" },
      "old-passkey",
    ),
  );
  await settled(() => expect(panel.textContent).toContain("Code sent to you@mail.test"));
  chain.answers = [escapeAnswer(1)];
  const input = panel.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "123456");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await settled(() =>
    expect(start).toHaveBeenCalledWith({ passkey: { credentialId: "new-passkey", publicKey: "spki" }, code: "123456" }),
  );
  await settled(() => expect(chain.wait).toHaveBeenCalledWith("0xescape", expect.anything()));
  // No payout wallet changed, so the window stays open (Settings closes it on a change) and shows the recovery.
  expect(changed).not.toHaveBeenCalled();
  await settled(() => expect(panel.textContent).toContain(words.wallet.realmsWallet));
  expect(panel.querySelector("input")).toBeNull();
  await settled(() => expect(chain.answers).toEqual([]));
  await settled(() => expect(appQueryClient.isFetching()).toBe(0));
  await settled(() => expect(panel.textContent).not.toContain(words.wallet.lostPasskey));
});

it("tells a device that still holds the passkey that there is nothing to recover", async () => {
  signedIn("0x22");
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(WALLET);
  passkeys.create.mockRejectedValue(new DOMException("exists", "InvalidStateError"));
  chain.answers = [NO_ESCAPE];
  const panel = await render(<PayoutWalletPanel wallet={WALLET.address} email="you@mail.test" onChanged={vi.fn()} />);
  await press(panel, words.wallet.lostPasskey);
  await press(panel, words.wallet.makeNewPasskey);
  await settled(() => expect(panel.textContent).toContain("This device already has your passkey."));
});
