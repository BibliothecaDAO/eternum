import { message } from "@bibliothecadao/types";
import { contractReasonOf } from "@bibliothecadao/provider";
import { fetchApi, readApi } from "@/runtime/app-api";
import { words } from "@/ui/design-system/kit/words";
import type { GameRef } from "@bibliothecadao/eternum/game-client";
import type { HeldRealm, HeldRealmsAnswer } from "@realms-world/identity";

export async function registerHomeSource(game: GameRef, realmId: number): Promise<void> {
  const response = await fetchApi(`/api/value/realm-entry?chainId=${game.chainId}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ gameId: game.gameId, realmId }),
  });
  if (response.ok) return;
  const reply = (await response.json().catch(() => null)) as { error?: string } | null;
  const messages: Record<string, string> = {
    realm_not_owned: message("notice.realmNotHeld"),
    realm_wallet_missing: message("notice.missingWallet"),
    realm_already_settled: message("notice.realmUsed"),
    realm_registration_refused: message("notice.realmRefused"),
    conflicting_entry_entitlement: message("notice.conflictingRealm"),
    settlement_not_open: words.homeStep.settlementNotOpen,
    settlement_closed: message("notice.registrationClosed"),
    realm_check_unavailable: message("notice.realmUnavailable"),
  };
  throw new Error(messages[reply?.error ?? ""] ?? message("notice.registrationFailed"));
}

export const isHomeAlreadyFounded = (error: unknown): boolean => contractReasonOf(error) === "owner already settled";

/**
 * The Realms the player's linked wallet holds, each with the index's map of it, from the Realm holdings index; empty
 * without a linked wallet.
 */
export async function readHeldRealms(): Promise<HeldRealm[]> {
  const response = await readApi("/api/value/held-realms", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error("held_realms_unavailable");
  return heldRealmsOf((await response.json()) as HeldRealmsAnswer);
}

/** The Realms of a held-Realms answer: each with its map, or, from a relay before the maps, its number alone. */
const heldRealmsOf = (answer: HeldRealmsAnswer): HeldRealm[] =>
  answer.held ?? answer.realms.map((realmId) => ({ realmId, map: null }));

/** A Realm number from 1 to 8,000, as typed. */
export const isRealmNumber = (value: string) => /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= 8000;
