import { message } from "@bibliothecadao/types";
import { words } from "@/ui/design-system/kit/words";
import { useAccountStore } from "@/hooks/store/use-account-store";
import { configureGameplayAccountSubmits } from "@bibliothecadao/eternum/game-client";
import { identityClient, useIdentitySession } from "@/hooks/context/identity-session";
import { parseEntryRoute, parsePlayRoute } from "@/play/navigation/play-route";
import { timeSigning } from "@/observability/slow-taps";
import { requireOpenShard } from "@/runtime/world/shards";
import { useGameRouteSpectateIntent } from "@/utils/spectator-session";
import { getShardRpcProvider } from "@/utils/shard-rpc-provider";
import { DeviceLimitError, DeviceRemovedError, getOrCreateDeviceKey, joinRealmsAccount } from "@bibliothecadao/eternum";
import type { Shard } from "@bibliothecadao/eternum/game-client";
import { IdentityRequestError } from "@realms-world/identity";
import type { ReactNode } from "react";
import { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

// The account is joined when a player enters a game to play: its deploy happens at game entry, not in the first click,
// and never for a shard the player only opens or spectates. This is the root of every game route, so it is where the
// route's spectate intent is resolved for everything under it.
const usePlayingShardChainId = (): string | null => {
  const location = useLocation();
  const spectating = useGameRouteSpectateIntent();
  const game = parsePlayRoute(location) ?? parseEntryRoute(location);
  return game && !spectating ? game.chainId : null;
};

/** Keyed by chain id, so moving between the scenes of one game keeps the joined account. */
const useGameplayShard = (onError: (message: string) => void): Shard | null => {
  const routeChainId = usePlayingShardChainId();
  const [shard, setShard] = useState<Shard | null>(null);
  useEffect(() => {
    if (!routeChainId) return;
    let active = true;
    requireOpenShard(routeChainId).then(
      (resolved) => active && setShard((current) => (current?.chainId === resolved.chainId ? current : resolved)),
      (error: unknown) => active && onError(error instanceof Error ? error.message : "Shard could not be opened"),
    );
    return () => {
      active = false;
    };
  }, [routeChainId, onError]);
  return shard;
};

export const joinGameplayAccount = async (shard: Shard, realmsId: string) => {
  const account = await joinRealmsAccount({
    provider: getShardRpcProvider(shard.rpcUrl),
    shard,
    realmsId,
    device: getOrCreateDeviceKey(localStorage),
    approve: identityClient.approveDeviceChange,
  });
  return configureGameplayAccountSubmits(timeSigning(account), shard);
};

/**
 * Makes this browser's device key a signer of the signed-in player's Realms account on the current shard: the
 * account is deployed on first play, or this device is added to it, each with the guardian's approval.
 */
export function GameplayAccountSync({ children }: { children: ReactNode }) {
  // Keyed by the session object, not only the Realms id: a new sign-in retries the join.
  const identity = useIdentitySession();
  const session = identity.status === "signed-in" ? identity.session : null;
  const setGameplayAccount = useAccountStore((state) => state.setGameplayAccount);
  const reportShardFailure = useCallback(
    (message: string) => {
      console.error("gameplay_shard_open_failed", { error: message });
      setGameplayAccount(null, null, accountSetupFailed());
    },
    [setGameplayAccount],
  );
  const shard = useGameplayShard(reportShardFailure);

  useEffect(() => {
    if (identity.status === "loading") return;
    const realmsId = session?.user.realmsId;
    if (!realmsId) {
      setGameplayAccount(null, null);
      return;
    }
    if (!shard) return;
    let active = true;
    let nextAsk: ReturnType<typeof setTimeout> | undefined;
    const join = (failures: number) =>
      joinGameplayAccount(shard, realmsId).then(
        (account) => active && setGameplayAccount(account, realmsId),
        (error: unknown) => {
          reportJoinFailure(error);
          if (!active) return;
          if (isJoinRefused(error)) markGameplayAccountUnavailable(error);
          else nextAsk = setTimeout(() => void join(failures + 1), joinAgainMs(failures));
        },
      );
    setGameplayAccount(null, null);
    void join(0);
    return () => {
      active = false;
      clearTimeout(nextAsk);
    };
  }, [identity.status, session, setGameplayAccount, shard]);

  return <>{children}</>;
}

const FIRST_JOIN_AGAIN_MS = 2_000;
const JOIN_AGAIN_MS = 5_000;

export const joinAgainMs = (failures: number): number => (failures === 0 ? FIRST_JOIN_AGAIN_MS : JOIN_AGAIN_MS);

const RETRIED_REFUSALS = new Set([408, 409, 429]);

export const isJoinRefused = (error: unknown): boolean =>
  accountStateOf(error) !== null ||
  (error instanceof IdentityRequestError && error.status < 500 && !RETRIED_REFUSALS.has(error.status));

export const reportJoinFailure = (error: unknown) => {
  if (accountStateOf(error)) return;
  const message = error instanceof Error ? error.message : "Gameplay account provisioning failed";
  console.error("gameplay_account_sync_failed", { error: message });
};

/** The account state a player resolves themselves; it is not a failure and is not logged as an error. */
const DEVICE_REMOVED = words.profile.deviceRemovedLine;

export const isAccountStatePrompt = (provisioningError: string | null): boolean => provisioningError === DEVICE_REMOVED;

// Every surface shows the provisioning error to the player as is, so a failure is stored as one sentence and its
// detail (an RPC dump, a transaction's params) goes to the console only.
const accountSetupFailed = () => message("notice.accountSetup");

/** Both entry routes use the same device-limit recovery. */
export const DEVICE_LIMIT_REACHED = words.doorway.deviceLimit;

const ACCOUNT_REFUSALS: Record<string, string> = {
  device_revoked: DEVICE_REMOVED,
  get account_not_secured() {
    return message("notice.signIn");
  },
  get not_your_account() {
    return message("notice.accountMismatch");
  },
  device_limit: DEVICE_LIMIT_REACHED,
};

const accountStateOf = (error: unknown): string | null => {
  const code =
    error instanceof DeviceLimitError
      ? "device_limit"
      : error instanceof DeviceRemovedError
        ? "device_revoked"
        : error instanceof IdentityRequestError
          ? error.code
          : undefined;
  return code ? (ACCOUNT_REFUSALS[code] ?? null) : null;
};

export const markGameplayAccountUnavailable = (error: unknown) =>
  useAccountStore.getState().setGameplayAccount(null, null, accountStateOf(error) ?? accountSetupFailed());
