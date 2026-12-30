import { IdentityRequestError, type NewPasskey, type SignInOptions } from "@realms-world/identity";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { noteDefaultWallet, useDefaultWallet } from "@/hooks/context/default-wallet";
import { identityClient, identityUsername, type useIdentitySession } from "@/hooks/context/identity-session";
import { payoutAddressOf } from "@/hooks/context/payout-wallet";
import { readWalletEscapeAgain } from "@/hooks/context/wallet-escape";
import { l2Provider } from "@/runtime/l2-rpc";
import { invalidateWalletBalances } from "@/shell/value/token-balance";
import { failureSentence } from "@/ui/modules/identity/identity-failures";
import { createPasskey } from "@/ui/modules/identity/passkey";

export type WalletChange =
  | { kind: "link"; proof: SignInOptions }
  | { kind: "unlink" }
  | { kind: "default"; passkey: NewPasskey | undefined }
  | { kind: "recover"; passkey: NewPasskey };

export type SignedInPlayer = Extract<ReturnType<typeof useIdentitySession>, { status: "signed-in" }>["session"];

const makePasskey = (player: SignedInPlayer, replacing?: string): Promise<NewPasskey> => {
  const { realmsId, email } = player.user;
  return createPasskey({ realmsId, email, name: identityUsername(player) ?? email }, replacing);
};

const usePasskeyStep = (failure: "wallet" | "recover") => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (step: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await step();
    } catch (cause) {
      setError(failureSentence(failure, cause));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
};

export const useWalletCreation = (
  player: SignedInPlayer,
  onCreated: (address: string) => void,
  onCodeNeeded: (passkey: NewPasskey | undefined) => void,
) => {
  const { wallet } = useDefaultWallet();
  const { busy, error, run } = usePasskeyStep("wallet");
  const create = () =>
    run(async () => {
      const passkey = wallet ? undefined : await makePasskey(player);
      if (payoutAddressOf(player.user)) return onCodeNeeded(passkey);
      try {
        const made = await identityClient.createDefaultWallet({ passkey });
        noteDefaultWallet(player.user.realmsId, made);
        onCreated(made.address);
      } catch (cause) {
        if (cause instanceof IdentityRequestError && cause.code === "CODE_REQUIRED") return onCodeNeeded(passkey);
        throw cause;
      }
    });
  return { busy, error, unknown: wallet === undefined, create: () => void create() };
};

export const useRecoveryPasskey = (
  player: SignedInPlayer,
  replacing: string,
  onPasskey: (passkey: NewPasskey) => void,
) => {
  const { busy, error, run } = usePasskeyStep("recover");
  return { busy, error, make: () => void run(async () => onPasskey(await makePasskey(player, replacing))) };
};

export const useSpendCode = (player: SignedInPlayer, change: WalletChange) => {
  const queryClient = useQueryClient();
  const { wallet } = useDefaultWallet();
  return async (code: string) => {
    if (change.kind === "recover") {
      const started = await identityClient.startWalletRecovery({ passkey: change.passkey, code });
      await l2Provider().waitForTransaction(started, { retryInterval: 1_000 });
      if (wallet) await readWalletEscapeAgain(wallet.address);
      return;
    }
    let address: string | undefined;
    if (change.kind === "link") address = await identityClient.linkWallet({ ...change.proof, code });
    else if (change.kind === "unlink") await identityClient.unlinkWallet(code);
    else {
      const made = await identityClient.createDefaultWallet({ passkey: change.passkey, code });
      noteDefaultWallet(player.user.realmsId, made);
      address = made.address;
    }
    void invalidateWalletBalances(queryClient);
    return address;
  };
};

export const changeRefusal = (change: WalletChange, cause: unknown): string =>
  failureSentence(change.kind === "default" ? "wallet" : change.kind, cause);
