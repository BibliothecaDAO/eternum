import type { DefaultWallet } from "@realms-world/identity";
import { useCallback, useEffect, useMemo } from "react";
import { create } from "zustand";

import { identityClient, useIdentitySession, useIdentitySessionStore } from "./identity-session";

/** What this page knows of an account's default wallet: not read yet, its read failed, or read (null: it has none). */
type WalletRead = { kind: "unread" } | { kind: "failed" } | { kind: "read"; wallet: DefaultWallet | null };

/**
 * The signed-in account's default wallet, read once per account and again on a retry. `revision` counts every change,
 * so a read that started before a newer answer (the wallet just made) never replaces it.
 */
const useDefaultWalletStore = create<{ owner: string | null; read: WalletRead; revision: number }>()(() => ({
  owner: null,
  read: { kind: "unread" },
  revision: 0,
}));

const settle = (realmsId: string, read: WalletRead) => {
  if (read.kind === "read" && read.wallet) rememberWallet(read.wallet);
  useDefaultWalletStore.setState((state) => ({ owner: realmsId, read, revision: state.revision + 1 }));
};

const REMEMBERED_WALLET = "realms.default-wallet";

const rememberWallet = (wallet: DefaultWallet) => {
  try {
    localStorage.setItem(REMEMBERED_WALLET, JSON.stringify(wallet));
  } catch (error) {
    console.error("default_wallet_not_remembered", error);
  }
};

const rememberedWallet = (): DefaultWallet | null => {
  try {
    return JSON.parse(localStorage.getItem(REMEMBERED_WALLET) ?? "null") as DefaultWallet | null;
  } catch {
    return null;
  }
};

export const forgetRememberedWallet = () => localStorage.removeItem(REMEMBERED_WALLET);

export const useOwnWallet = (): ReturnType<typeof useDefaultWallet> => {
  const { status } = useIdentitySession();
  const read = useDefaultWallet();
  const remembered = useMemo(() => (status === "anonymous" ? rememberedWallet() : null), [status]);
  return status === "anonymous" ? { ...read, wallet: remembered } : read;
};

const RETRY_AFTER_MS = 30_000;
let retryAfterFailure: ReturnType<typeof setTimeout> | undefined;

const retryLater = () => {
  if (retryAfterFailure !== undefined) return;
  retryAfterFailure = setTimeout(() => {
    retryAfterFailure = undefined;
    const realmsId = useIdentitySessionStore.getState().session?.user.realmsId;
    const { owner, read } = useDefaultWalletStore.getState();
    if (realmsId && owner === realmsId && read.kind === "failed") void readFor(realmsId);
  }, RETRY_AFTER_MS);
};

const readFor = async (realmsId: string) => {
  const started = useDefaultWalletStore.getState().revision;
  const current = () =>
    useDefaultWalletStore.getState().revision === started &&
    useIdentitySessionStore.getState().session?.user.realmsId === realmsId;
  try {
    const wallet = await identityClient.readDefaultWallet();
    if (current()) settle(realmsId, { kind: "read", wallet });
  } catch (error) {
    console.error("default_wallet_read_failed", error);
    if (current()) {
      settle(realmsId, { kind: "failed" });
      retryLater();
    }
  }
};

/** The account's wallet just made: every surface shows it at once, and no older read replaces it. */
export const noteDefaultWallet = (realmsId: string, wallet: DefaultWallet) =>
  settle(realmsId, { kind: "read", wallet });

/**
 * The signed-in account's default wallet: `wallet` is undefined while unknown (being read, or its read failed, then
 * `failed` and `retry`), null when the account has none or no one is signed in. Unknown is never taken for none: a
 * surface that needs to know waits or offers the retry. A failed read is tried again when a surface mounts.
 */
export const useDefaultWallet = (): {
  wallet: DefaultWallet | null | undefined;
  failed: boolean;
  retry: () => void;
} => {
  const identity = useIdentitySession();
  const realmsId = identity.status === "signed-in" ? identity.session.user.realmsId : null;
  const { owner, read } = useDefaultWalletStore();
  const retry = useCallback(() => {
    if (realmsId) void readFor(realmsId);
  }, [realmsId]);
  useEffect(() => {
    const state = useDefaultWalletStore.getState();
    if (realmsId && !(state.owner === realmsId && state.read.kind === "read")) void readFor(realmsId);
  }, [realmsId]);
  if (identity.status === "loading") return { wallet: undefined, failed: false, retry };
  if (realmsId === null) return { wallet: null, failed: false, retry };
  if (owner !== realmsId) return { wallet: undefined, failed: false, retry };
  return { wallet: read.kind === "read" ? read.wallet : undefined, failed: read.kind === "failed", retry };
};
