import type { ShopRelayRefusal } from "@realms-world/identity";
import { isContractRevert } from "@realms-world/value-ledger";
import { PlayerRequestError } from "./player-request";

interface ChainRefusalRule<Code extends string = string> {
  readonly reason: string;
  readonly status: 400 | 409;
  readonly code: Code;
}

interface OperatorChainErrorOptions {
  readonly unavailable: string;
  readonly invalid: string;
  readonly rules?: readonly ChainRefusalRule[];
}

const OPERATOR_INFRA_REASONS: readonly string[] = ["only ledger operator"];

const COMMON_CHAIN_REFUSALS: readonly ChainRefusalRule<ShopRelayRefusal>[] = [
  { reason: "seal already held", status: 409, code: "seal_already_held" },
  { reason: "pack already claimed", status: 409, code: "pack_already_claimed" },
  { reason: "fragment credit differs", status: 409, code: "already_credited" },
  { reason: "pack credit differs", status: 409, code: "already_credited" },
  { reason: "seal credit differs", status: 409, code: "already_credited" },
  { reason: "game ended", status: 409, code: "game_ended" },
  { reason: "game does not exist", status: 409, code: "game_not_found" },
  { reason: "game has no release", status: 409, code: "game_not_found" },
  { reason: "prepare an existing game", status: 409, code: "game_not_found" },
  { reason: "item count overflow", status: 409, code: "item_count_overflow" },
];

const INVALID_INPUT_REASONS: readonly string[] = [
  "empty fragment credit",
  "invalid fragment account",
  "empty pack credit",
  "invalid pack account",
  "empty seal credit",
  "invalid seal account",
  "game id zero is reserved",
  "invalid entitlement owner",
];

export const REALM_REGISTRATION_REFUSALS: readonly ChainRefusalRule[] = [
  { reason: "Realm already settled", status: 409, code: "realm_already_settled" },
  { reason: "conflicting entry entitlement", status: 409, code: "conflicting_entry_entitlement" },
  { reason: "Realm already registered", status: 409, code: "realm_registration_refused" },
  { reason: "Realm reserved for another owner", status: 409, code: "realm_registration_refused" },
  { reason: "Realm belongs to another Aspect", status: 409, code: "realm_registration_refused" },
  { reason: "owner has no open home", status: 409, code: "realm_registration_refused" },
  { reason: "home owner changed", status: 409, code: "realm_registration_refused" },
  { reason: "invalid canonical realm", status: 409, code: "realm_registration_refused" },
  { reason: "invalid home source", status: 409, code: "realm_registration_refused" },
  { reason: "held Realm uses catalogue", status: 409, code: "realm_registration_refused" },
];

export function mapOperatorChainError(error: unknown, options: OperatorChainErrorOptions): PlayerRequestError {
  if (error instanceof PlayerRequestError) return error;
  if (OPERATOR_INFRA_REASONS.some((reason) => isContractRevert(error, reason))) {
    return new PlayerRequestError(503, options.unavailable);
  }
  for (const rule of options.rules ?? []) {
    if (isContractRevert(error, rule.reason)) return new PlayerRequestError(rule.status, rule.code);
  }
  for (const rule of COMMON_CHAIN_REFUSALS) {
    if (isContractRevert(error, rule.reason)) return new PlayerRequestError(rule.status, rule.code);
  }
  if (INVALID_INPUT_REASONS.some((reason) => isContractRevert(error, reason))) {
    return new PlayerRequestError(400, options.invalid);
  }
  return new PlayerRequestError(503, options.unavailable);
}
