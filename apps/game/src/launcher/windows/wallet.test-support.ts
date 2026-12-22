import type { Session } from "@realms-world/identity";
import { act } from "react";
import { vi } from "vitest";

import { noteDefaultWallet } from "@/hooks/context/default-wallet";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { LAB_REALMS_WALLET } from "@/shell/lab/app-lab-fixtures";
import { answerWalletReads, labWalletAnswers } from "@/shell/lab/lab-wallet";

export const WALLET = { ...LAB_REALMS_WALLET, origin: "https://realms.test", rpId: "realms.test" };

let players = 0;

export const signInWithWallet = ({
  linked = WALLET.address,
  hasWallet = true,
  recovering = false,
}: {
  linked?: string | null;
  hasWallet?: boolean;
  recovering?: boolean;
} = {}) => {
  const realmsId = `0x${(++players).toString(16)}`;
  const session: Session = {
    session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
    user: { id: "u", realmsId, name: "Ysolde", email: "you@mail.test", ...(linked && { address: linked }) },
  };
  vi.spyOn(identityClient, "getSession").mockImplementation(async () => useIdentitySessionStore.getState().session);
  vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue({ success: true, expires_at: 0 });
  for (const [name, answer] of Object.entries(labWalletAnswers(hasWallet, async () => {})))
    vi.spyOn(identityClient, name as "readDefaultWallet").mockImplementation(answer as never);
  vi.mocked(identityClient.readDefaultWallet).mockResolvedValue(hasWallet ? WALLET : null);
  vi.mocked(identityClient.createDefaultWallet).mockResolvedValue(WALLET);
  if (hasWallet) noteDefaultWallet(realmsId, WALLET);
  useIdentitySessionStore.setState({ status: "signed-in", session, error: null });
  return answerWalletReads(recovering);
};

export const settled = (check: () => void) =>
  vi.waitFor(async () => {
    await act(async () => {});
    check();
  });
