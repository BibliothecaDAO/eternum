import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readsSettled } from "@/testing/settles";

vi.mock("../herald", async (original) => ({
  ...(await original<typeof import("../herald")>()),
  useDirectory: () => ({ data: undefined }),
}));

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { REFERRALS_WORDS, SEAL_CODE_WORDS, SHOP_WORDS } from "@/ui/design-system/kit/words";

import { ReferralCodes } from "./referral-codes";

const unmounts: (() => Promise<void>)[] = [];

beforeEach(() => {
  useIdentitySessionStore.setState({
    status: "signed-in",
    session: {
      session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
      user: { id: "u", realmsId: "0x7", name: "Ysolde", email: "you@mail.test" },
    },
  } as never);
  vi.spyOn(identityClient, "getOrderIntent").mockResolvedValue({ order: null } as never);
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "ABCD2345", aspect: null } as never);
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
});

afterEach(async () => {
  for (const unmount of unmounts.splice(0)) await unmount();
  vi.restoreAllMocks();
});

const mount = async () => {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <ReferralCodes />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  );
  unmounts.push(async () => {
    await act(async () => root.unmount());
    container.remove();
  });
  await vi.waitFor(() => expect(container.querySelector("[data-referrals-code]")).not.toBeNull());
  await readsSettled(client);
  return container;
};

it("shows the account's own code and a box for a friend's code while it can still join, then whose invite it joined", async () => {
  const open = vi.spyOn(identityClient, "inviteClaimOpen").mockResolvedValueOnce(true).mockResolvedValue(false);
  vi.spyOn(identityClient, "joinedShare")
    .mockResolvedValueOnce(null)
    .mockResolvedValue({ kind: "aspect", chainId: null, gameId: null, moment: 1, name: "Emberhand" } as never);
  const redeem = vi
    .spyOn(identityClient, "redeemSealCode")
    .mockResolvedValue({ held: false, invite: { name: "Emberhand" } } as never);
  const codes = await mount();
  expect(codes.querySelector("[data-referrals-code]")?.textContent).toContain(REFERRALS_WORDS.yourCode);
  expect(codes.querySelector("[data-referrals-code]")?.textContent).toContain("ABCD2345");
  await vi.waitFor(() => expect(codes.querySelector("[data-friend-code] input")).not.toBeNull());
  expect(codes.querySelector("[data-friend-code]")?.textContent).toContain(REFERRALS_WORDS.friendCode);
  const input = codes.querySelector<HTMLInputElement>("[data-friend-code] input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "WXYZ2345");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () =>
    [...codes.querySelectorAll<HTMLButtonElement>("[data-friend-code] button")]
      .find((button) => button.textContent === SEAL_CODE_WORDS.redeem)!
      .click(),
  );
  expect(redeem).toHaveBeenCalledWith("WXYZ2345");
  await vi.waitFor(() => expect(codes.textContent).toContain(SEAL_CODE_WORDS.joinedInvite("Emberhand")));
  expect(codes.querySelector("[data-friend-code]")).toBeNull();
  expect(open).toHaveBeenCalledTimes(2);
});

it("shows only the account's own code once it can no longer join an invite", async () => {
  vi.spyOn(identityClient, "inviteClaimOpen").mockResolvedValue(false);
  const codes = await mount();
  expect(codes.querySelector("[data-friend-code]")).toBeNull();
  expect(codes.textContent).toBe(`${REFERRALS_WORDS.yourCode}ABCD2345${SHOP_WORDS.copyCode}`);
});

it("offers the box when identity cannot say whether the account can still join", async () => {
  vi.spyOn(identityClient, "inviteClaimOpen").mockResolvedValue(null);
  const codes = await mount();
  await vi.waitFor(() => expect(codes.querySelector("[data-friend-code] input")).not.toBeNull());
});
