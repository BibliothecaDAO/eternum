import type { DefaultWallet, Session } from "@realms-world/identity";
import { vi } from "vitest";

import { noteDefaultWallet } from "@/hooks/context/default-wallet";
import { identityClient, useIdentitySessionStore } from "@/hooks/context/identity-session";
import { appQueryClient } from "@/runtime/query-client";
import { LAB_REALMS_WALLET, LAB_WALLET_STANDINGS } from "@/shell/lab/app-lab-fixtures";
import { answerWalletReads, labWalletAnswers } from "@/shell/lab/lab-wallet";

import { giveTestPageAPasskeyDevice } from "./passkey-device";

const OWNER_PASSKEY = Buffer.from("owner").toString("base64url");
export const REALMS_WALLET_ADDRESS = LAB_REALMS_WALLET.address;

let players = 0;

interface TestPlayer {
  linked?: string | null;
  hasWallet?: boolean;
  recovering?: boolean;
  classHash?: string;
  holdsPasskey?: boolean;
  createdAt?: string;
}

export const signInTestPlayer = ({
  linked = REALMS_WALLET_ADDRESS,
  hasWallet = true,
  recovering = false,
  classHash,
  holdsPasskey = true,
  createdAt,
}: TestPlayer = {}) => {
  const realmsId = `0x${(++players).toString(16)}`;
  const session: Session = {
    session: { id: "s", expiresAt: "2099-01-01T00:00:00.000Z", userId: "u" },
    user: { id: "u", realmsId, name: "Ysolde", email: "you@mail.test", createdAt, ...(linked && { address: linked }) },
  };
  const device = giveTestPageAPasskeyDevice();
  const wallet: DefaultWallet = {
    address: REALMS_WALLET_ADDRESS,
    credentialId: OWNER_PASSKEY,
    publicKeyX: holdsPasskey ? device.hold(OWNER_PASSKEY).publicKeyX : "0x1",
    origin: window.location.origin,
    rpId: window.location.hostname,
  };
  const { buildDefaultWalletCall, executeDefaultWalletCall, startWalletRecovery } = labWalletAnswers(
    hasWallet,
    async () => {},
  );
  const identity = {
    build: vi.spyOn(identityClient, "buildDefaultWalletCall").mockImplementation(buildDefaultWalletCall!),
    execute: vi.spyOn(identityClient, "executeDefaultWalletCall").mockImplementation(executeDefaultWalletCall!),
    recover: vi.spyOn(identityClient, "startWalletRecovery").mockImplementation(startWalletRecovery!),
    create: vi.spyOn(identityClient, "createDefaultWallet").mockResolvedValue(wallet),
  };
  vi.spyOn(identityClient, "readWalletStanding").mockResolvedValue(LAB_WALLET_STANDINGS.open);
  vi.spyOn(identityClient, "readDefaultWallet").mockResolvedValue(hasWallet ? wallet : null);
  vi.spyOn(identityClient, "getSession").mockImplementation(async () => useIdentitySessionStore.getState().session);
  vi.spyOn(identityClient, "sendSignInCode").mockResolvedValue({ success: true, expires_at: 0 });
  if (hasWallet) noteDefaultWallet(realmsId, wallet);
  const signIn = () => useIdentitySessionStore.setState({ status: "signed-in", session, error: null });
  signIn();
  const restoreReads = answerWalletReads(recovering, classHash);
  const leave = () => {
    restoreReads();
    useIdentitySessionStore.setState({ status: "loading", session: null, error: null });
    appQueryClient.clear();
    Reflect.deleteProperty(navigator, "credentials");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  };
  return { device, identity, signIn, leave };
};
