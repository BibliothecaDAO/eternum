import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { partnerCheckMessage, type AccountPartner, type Session } from "@realms-world/identity";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { accountAnswers, leaveThePage } from "@/shell/standing-prompts-fixture";
import { nonEmpty } from "@/testing/non-empty";
import { giveTestPageAnInterfaceSurface } from "@/testing/interface-surface";
import { readsSettled } from "@/testing/settles";
import { shortAddress } from "@/ui/design-system/kit/address";
import { words } from "@/ui/design-system/kit/words";
import { StandingPopup } from "@/ui/features/frontier/popups/standing-popup";

import { PartnerCheckCard, PartnerCheckFlow, PartnerCheckPopup, type PartnerCheckStep } from "./partner-check";
import { PartnerRows, ProfilePartnerRows } from "./partner-profile";

const WALLET = "0xbbe3a1c09d2f4e7b8c55a6f0e91d2c3b5a7f43bc";
const UNTAGGED: AccountPartner = { partner: "clash-of-coins", invited: true, tag: null };
const TAGGED: AccountPartner = { ...UNTAGGED, tag: { wallet: WALLET, verifiedAt: 1_765_300_000 } };

const PLAYER = "0x7";
const SESSION = {
  session: { id: "s", expiresAt: "2026-12-01T00:00:00Z", userId: PLAYER },
  user: { id: PLAYER, realmsId: PLAYER, name: "Player", email: "player@mail.test" },
} satisfies Session;

const SIGNATURE = `0x${"ab".repeat(65)}`;

const privy = vi.hoisted(() => ({ wallet: null as unknown }));
vi.mock("@privy-io/react-auth", () => ({
  PrivyProvider: ({ children }: { children: ReactNode }) => children,
  usePrivy: () => ({ ready: true }),
  useConnectWallet: (callbacks?: { onSuccess?: (params: { wallet: unknown }) => void }) => ({
    connectWallet: () => callbacks?.onSuccess?.({ wallet: privy.wallet }),
  }),
}));
vi.mock("@privy-io/react-auth/solana", () => ({ toSolanaWalletConnectors: () => ({}) }));

beforeEach(giveTestPageAnInterfaceSurface);

afterEach(async () => {
  await leaveThePage("another");
  vi.restoreAllMocks();
});

const render = async (node: ReactNode) => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () => root.render(<QueryClientProvider client={client}>{node}</QueryClientProvider>));
  await readsSettled(client);
  return {
    text: () => document.body.textContent ?? "",
    press: (label: string) =>
      act(async () =>
        [...document.body.querySelectorAll("button")].find((button) => button.textContent === label)?.click(),
      ),
    done: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
};

it("shows a partner whose list is loaded with the partner's own mark and its check", async () => {
  vi.spyOn(identityClient, "accountPartners").mockResolvedValue({ privyAppId: "privy", partners: [UNTAGGED] });
  const page = await render(<ProfilePartnerRows owner="0xa1" />);

  expect(document.body.querySelector("[data-icon='brand-clash-of-coins']")).not.toBeNull();
  expect(document.body.querySelector("[data-partner-check='clash-of-coins']")).not.toBeNull();
  expect(page.text()).toContain(words.partnerCheck.check);
  await page.done();
});

it("keeps the popup up on the verified card once the account is tagged, until the player presses OK", async () => {
  const service = accountAnswers();
  vi.spyOn(identityClient, "getSession").mockResolvedValue(SESSION);
  vi.spyOn(identityClient, "addOpeningProgress").mockImplementation((additions) => service.add(additions));
  useIdentitySessionStore.getState().applySession(SESSION);
  const partners = vi
    .spyOn(identityClient, "accountPartners")
    .mockResolvedValue({ privyAppId: "privy", partners: [UNTAGGED] });
  const signed: string[] = [];
  privy.wallet = {
    type: "ethereum",
    address: WALLET,
    switchChain: async () => undefined,
    sign: async (message: string) => {
      signed.push(message);
      return SIGNATURE;
    },
  };
  const checked = vi.spyOn(identityClient, "checkPartnerWallet").mockImplementation(async () => {
    partners.mockResolvedValue({ privyAppId: "privy", partners: [TAGGED] });
    return { verdict: "verified", wallet: WALLET, verifiedAt: 1_765_300_000 };
  });
  const line = () => document.body.querySelector("[data-popup-line]")?.textContent ?? null;
  const popup = await render(<PartnerCheckPopup clear />);
  await vi.waitFor(() => expect(line()).toBe(words.partnerCheck.line("clash-of-coins")));

  await popup.press(words.partnerCheck.check);

  await vi.waitFor(() => expect(line()).toBe(words.partnerCheck.verifiedLine("clash-of-coins")));
  expect(signed).toEqual([partnerCheckMessage({ partner: "clash-of-coins", name: "Player", wallet: WALLET })]);
  expect(checked).toHaveBeenCalledWith("clash-of-coins", { wallet: WALLET, signature: SIGNATURE });
  await vi.waitFor(() => expect(partners.mock.calls.length).toBeGreaterThan(1));
  expect(line()).toBe(words.partnerCheck.verifiedLine("clash-of-coins"));
  await popup.press(words.partnerCheck.ok);
  expect(line()).toBeNull();
  await popup.done();
});

it("offers the check on a partner row until the account is tagged, then names the wallet that verified it", async () => {
  const checked: string[] = [];
  const untagged = await render(<PartnerRows partners={[UNTAGGED]} onCheck={(partner) => checked.push(partner)} />);
  await untagged.press(words.partnerCheck.check);
  expect(checked).toEqual(["clash-of-coins"]);
  expect(untagged.text()).toContain(words.partnerCheck.line("clash-of-coins"));
  await untagged.done();

  const tagged = await render(<PartnerRows partners={[TAGGED]} onCheck={() => undefined} />);
  expect(tagged.text()).toContain(words.partnerCheck.verified(shortAddress(WALLET)));
  expect(tagged.text()).not.toContain(words.partnerCheck.check);
  await tagged.done();
});

it("says on the card what each step of the check means and offers the one thing to do next", async () => {
  const says: Record<PartnerCheckStep, { line: string; action: string | null; dismiss: string }> = {
    ask: {
      line: words.partnerCheck.line("clash-of-coins"),
      action: words.partnerCheck.check,
      dismiss: words.partnerCheck.notNow,
    },
    connecting: { line: words.partnerCheck.connecting, action: null, dismiss: words.partnerCheck.cancel },
    signing: { line: words.partnerCheck.sign, action: null, dismiss: words.partnerCheck.cancel },
    checking: { line: words.partnerCheck.checking("clash-of-coins"), action: null, dismiss: words.partnerCheck.cancel },
    verified: { line: words.partnerCheck.verifiedLine("clash-of-coins"), action: null, dismiss: words.partnerCheck.ok },
    notListed: {
      line: words.partnerCheck.notListedLine("clash-of-coins"),
      action: words.partnerCheck.tryAnother,
      dismiss: words.partnerCheck.close,
    },
    taken: {
      line: words.partnerCheck.takenLine,
      action: words.partnerCheck.tryAnother,
      dismiss: words.partnerCheck.close,
    },
    unproven: {
      line: words.partnerCheck.unprovenLine,
      action: words.partnerCheck.tryAnother,
      dismiss: words.partnerCheck.close,
    },
    declined: {
      line: words.partnerCheck.declined,
      action: words.partnerCheck.tryAgain,
      dismiss: words.partnerCheck.notNow,
    },
    failed: {
      line: words.partnerCheck.failed,
      action: words.partnerCheck.tryAgain,
      dismiss: words.partnerCheck.notNow,
    },
  };
  for (const [step, say] of nonEmpty(Object.entries(says) as [PartnerCheckStep, (typeof says)[PartnerCheckStep]][])) {
    const pressed: string[] = [];
    const card = await render(
      <PartnerCheckCard
        Card={StandingPopup}
        partner="clash-of-coins"
        step={step}
        onCheck={() => pressed.push("check")}
        onClose={() => pressed.push("close")}
      />,
    );
    expect(document.body.querySelector("[data-popup-line]")?.textContent).toBe(say.line);
    if (say.action) await card.press(say.action);
    await card.press(say.dismiss);
    expect(pressed).toEqual(say.action ? ["check", "close"] : ["close"]);
    await card.done();
  }
});

it("says the check could not run when no wallet chooser is configured, instead of waiting for a wallet", async () => {
  const card = await render(
    <PartnerCheckFlow
      Card={StandingPopup}
      partner="clash-of-coins"
      privyAppId={null}
      opening="ask"
      onClose={() => undefined}
    />,
  );

  await card.press(words.partnerCheck.check);

  expect(document.body.querySelector("[data-popup-line]")?.textContent).toBe(words.partnerCheck.failed);
  await card.done();
});
