import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MAINNET_TOKENS } from "@realms-world/chain";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

vi.hoisted(() => vi.stubGlobal("fetch", async () => new Response(null, { status: 401 })));
const balances = vi.hoisted(() => new Map<bigint, string>());
const tokensRead = vi.hoisted(() => new Set<bigint>());
vi.mock("@/runtime/l2-rpc", async (actual) => ({
  ...(await actual<typeof import("@/runtime/l2-rpc")>()),
  l2Provider: () => ({
    callContract: async ({ contractAddress }: { contractAddress: string }) => {
      tokensRead.add(BigInt(contractAddress));
      return [balances.get(BigInt(contractAddress)) ?? "0", "0"];
    },
  }),
}));

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { IdentityRequestError, type Session } from "@realms-world/identity";

import { DeleteAccount } from "./account-deletion";
import { nonEmpty } from "@/testing/non-empty";
import { words } from "@/ui/design-system/kit/words";

const EMAIL = "leaving@mail.test";
const SESSION = {
  session: { id: "s", expiresAt: "2026-12-01T00:00:00Z", userId: "u" },
  user: { id: "u", realmsId: "0x7", name: "Leaving", email: EMAIL },
} satisfies Session;

const At = () => <p>{useLocation().hash}</p>;

const mounted: (() => Promise<void>)[] = [];

/** Settings' Delete account row, on Settings, with Play to land on. */
const mount = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/profile/settings"]}>
          <Routes>
            <Route path="/profile/settings" element={<DeleteAccount email={EMAIL} />} />
            <Route path="/profile" element={<At />} />
            <Route path="/" element={<p>Play</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  mounted.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  return container;
};

const press = async (word: string) =>
  act(async () => [...document.body.querySelectorAll("button")].find((button) => button.textContent === word)!.click());

const typeCode = async (code: string) => {
  const input = document.body.querySelector<HTMLInputElement>(".app-code input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, code);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

afterEach(async () => {
  for (const unmount of mounted.splice(0)) await unmount();
  vi.restoreAllMocks();
  balances.clear();
  tokensRead.clear();
  useIdentitySessionStore.getState().applySession(null);
});

it("says what is deleted and what stays, the wallet's recovery included, before any code is sent", async () => {
  const sendCode = vi.spyOn(identityClient, "sendSignInCode");
  await mount();
  const kindOf = (word: string) =>
    [...document.body.querySelectorAll("button")].find((button) => button.textContent === word)?.dataset.kind;
  expect(kindOf(words.accountDeletion.title)).toBe("danger");
  await press(words.accountDeletion.title);
  expect(kindOf(words.accountDeletion.sendCode)).toBe("danger");
  const sheet = document.body.textContent!;
  expect(sheet).toContain("permanent");
  expect(sheet).toContain(words.accountDeletion.goes[2]);
  for (const line of nonEmpty(words.accountDeletion.stays)) expect(sheet).toContain(line);
  expect(sendCode).not.toHaveBeenCalled();
});

const accountWithWallet = (realmsId: string) => {
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue({
    address: "0x5",
    credentialId: "passkey",
    publicKeyX: "0x1",
    origin: window.location.origin,
    rpId: window.location.hostname,
  });
  const session = { ...SESSION, user: { ...SESSION.user, realmsId } };
  vi.spyOn(identityClient, "getSession").mockResolvedValue(session);
  useIdentitySessionStore.getState().applySession(session);
};

const heldInSheet = () =>
  [...document.body.querySelectorAll<HTMLElement>("[data-wallet-holding]")].map((row) => row.dataset.walletHolding);

it("shows only what the Realms wallet still holds, and Send leads to the wallet while deletion stays open", async () => {
  accountWithWallet("0x70");
  balances.set(BigInt(MAINNET_TOKENS.usdc.address), String(12_500_000));
  const page = await mount();
  await press(words.accountDeletion.title);
  await vi.waitFor(() => expect(heldInSheet()).toEqual(["usdc"]));
  const sheet = document.body.textContent!;
  expect(sheet).toContain(words.accountDeletion.walletHolds);
  expect(sheet).toContain("12.5");
  expect(sheet).toContain(words.accountDeletion.sendCode);
  await press(words.wallet.send);
  expect(page.textContent).toBe("#wallet");
});

it("says nothing of an empty wallet", async () => {
  accountWithWallet("0x71");
  await mount();
  await press(words.accountDeletion.title);
  await vi.waitFor(() => expect(tokensRead.size).toBe(Object.keys(MAINNET_TOKENS).length));
  await vi.waitFor(() => expect(document.body.querySelector("[role=status]")).toBeNull());
  expect(document.body.textContent).not.toContain(words.accountDeletion.walletHolds);
  expect(document.body.textContent).toContain(words.accountDeletion.sendCode);
});

it("deletes the account with the emailed code, says a wrong one, and lands signed out on Play", async () => {
  vi.spyOn(identityClient, "getSession").mockResolvedValue(SESSION);
  useIdentitySessionStore.getState().applySession(SESSION);
  const sendCode = vi
    .spyOn(identityClient, "sendSignInCode")
    .mockResolvedValue({ success: true, expires_at: Date.now() / 1000 + 300 });
  const deleteAccount = vi
    .spyOn(identityClient, "deleteAccount")
    .mockRejectedValueOnce(new IdentityRequestError(400, "INVALID_OTP"))
    .mockResolvedValueOnce();
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(null);
  const page = await mount();
  await press(words.accountDeletion.title);
  await press(words.accountDeletion.sendCode);
  expect(sendCode).toHaveBeenCalledWith(EMAIL);

  await typeCode("111111");
  expect(document.body.textContent).toContain("Wrong code.");
  expect(useIdentitySessionStore.getState().session).toBe(SESSION);

  await typeCode("222222");
  expect(deleteAccount.mock.calls).toEqual([["111111"], ["222222"]]);
  expect(useIdentitySessionStore.getState().session).toBeNull();
  expect(page.textContent).toBe("Play");
});
