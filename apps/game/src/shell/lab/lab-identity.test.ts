import { IdentityRequestError } from "@realms-world/identity";
import { afterEach, expect, it, vi } from "vitest";

import { identityClient } from "@/hooks/context/identity-session";

import { answerIdentityInTab } from "./lab-identity";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("answers every identity read in the tab, refusing the ones a lab does not serve, and puts the client back", async () => {
  const network = vi.fn(async () => new Response(null, { status: 500 }));
  vi.stubGlobal("fetch", network);
  const served = identityClient.inviteClaimOpen;
  const restore = answerIdentityInTab({ inviteClaimOpen: async () => false });

  expect(await identityClient.inviteClaimOpen()).toBe(false);
  await expect(identityClient.getSealCode()).rejects.toMatchObject({ status: 401, code: "unauthorized" });
  await expect(identityClient.getSealCode()).rejects.toBeInstanceOf(IdentityRequestError);
  expect(await identityClient.getSession()).toBeNull();
  expect(network).not.toHaveBeenCalled();

  restore();
  expect(identityClient.inviteClaimOpen).toBe(served);
  await identityClient.getSealCode().catch(() => undefined);
  expect(network).toHaveBeenCalledOnce();
});
