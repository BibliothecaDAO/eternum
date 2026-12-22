import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { settled } from "@/testing/launcher-page";
import { signInWithReads } from "@/testing/player-reads";
import { openWindowInTestPage } from "@/testing/small-window";
import { words } from "@/ui/design-system/kit/words";

import { InviteWindow } from "./invite-window";

const { friendCode, yourCode } = words.referrals;
const EMBERHAND = { kind: "aspect", chainId: null, gameId: null, moment: 1, name: "Emberhand" } as const;

let page: Awaited<ReturnType<typeof openWindowInTestPage>>;

beforeEach(() => {
  vi.spyOn(identityClient, "getOrderIntent").mockResolvedValue({ order: null, members: {} });
  vi.spyOn(identityClient, "createInvite").mockResolvedValue({ code: "ABCD2345", aspect: null });
  vi.spyOn(identityClient, "getSealCode").mockResolvedValue({ held: false });
  vi.spyOn(identityClient, "joinedShare").mockResolvedValue(null);
});

afterEach(async () => {
  await page.close();
  useIdentitySessionStore.setState({ status: "loading", session: null });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const open = async () => {
  page = await openWindowInTestPage(<InviteWindow owner={signInWithReads()} onClose={() => {}} />);
  await settled(() => expect(page.dialog()!.querySelector("[data-invite-code]")).not.toBeNull());
};

const ownCode = () => page.dialog()!.querySelector("[data-invite-code]")!.textContent;

it("shows the player's own code and a field for a friend's while they can still join, then whose invite they joined", async () => {
  vi.spyOn(identityClient, "inviteClaimOpen").mockResolvedValueOnce(true).mockResolvedValue(false);
  const redeem = vi
    .spyOn(identityClient, "redeemSealCode")
    .mockResolvedValue({ held: false, invite: { name: EMBERHAND.name } });
  await open();
  expect(ownCode()).toBe(`${yourCode}ABCD2345${words.shop.copyCode}`);
  await settled(() => expect(page.field(friendCode)).toBeTruthy());
  vi.mocked(identityClient.joinedShare).mockResolvedValue(EMBERHAND);
  await page.type(friendCode, "WXYZ2345");
  await page.press(words.sealCode.redeem);
  expect(redeem.mock.calls).toEqual([["WXYZ2345"]]);
  await settled(() => expect(page.text()).toContain(words.sealCode.joinedInvite(EMBERHAND.name)));
  await settled(() => expect(page.field(friendCode)).toBeFalsy());
});

it("shows only the player's own code once they can no longer join an invite", async () => {
  const claim = vi.spyOn(identityClient, "inviteClaimOpen").mockResolvedValue(false);
  await open();
  await settled(() => expect(claim).toHaveBeenCalledOnce());
  expect(ownCode()).toContain("ABCD2345");
  expect(page.field(friendCode)).toBeFalsy();
});

it("offers the friend's field when identity cannot say whether the player can still join", async () => {
  vi.spyOn(identityClient, "inviteClaimOpen").mockResolvedValue(null);
  await open();
  await settled(() => expect(page.field(friendCode)).toBeTruthy());
});

it("shows what a gift code typed as a friend's gives", async () => {
  vi.spyOn(identityClient, "inviteClaimOpen").mockResolvedValue(true);
  vi.spyOn(identityClient, "redeemSealCode").mockResolvedValue({ held: true, granted: "seal" });
  await open();
  await settled(() => expect(page.field(friendCode)).toBeTruthy());
  await page.type(friendCode, "SEAL2345");
  await page.press(words.sealCode.redeem);
  await settled(() => expect(page.dialog()!.querySelector("[data-reward]")).not.toBeNull());
  await page.press(words.shop.collect);
  expect(page.title()).toBe(words.referrals.invite);
});
