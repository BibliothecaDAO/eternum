import { shortString } from "starknet";
import { PlayerRequestError } from "./player-request";

interface ChainRefusalRule {
  readonly reason: string;
  readonly status: 400 | 409;
  readonly code: string;
}

interface OperatorChainErrorOptions {
  readonly unavailable: string;
  readonly invalid: string;
  readonly rules?: readonly ChainRefusalRule[];
}

interface InspectedError {
  readonly texts: readonly string[];
  readonly felts: ReadonlySet<bigint>;
}

const OPERATOR_INFRA_REASONS: readonly string[] = ["only ledger operator"];

const COMMON_CHAIN_REFUSALS: readonly ChainRefusalRule[] = [
  { reason: "seal already held", status: 409, code: "seal_already_held" },
  { reason: "pack already claimed", status: 409, code: "pack_already_claimed" },
  { reason: "fragment credit differs", status: 409, code: "already_credited" },
  { reason: "pack credit differs", status: 409, code: "already_credited" },
  { reason: "seal credit differs", status: 409, code: "already_credited" },
  { reason: "game ended", status: 409, code: "game_ended" },
  { reason: "item count overflow", status: 409, code: "item_count_overflow" },
];

const INVALID_INPUT_REASONS: readonly string[] = [
  "empty fragment credit",
  "invalid fragment account",
  "empty pack credit",
  "invalid pack account",
  "empty seal credit",
  "invalid seal account",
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

const HEX_FELT_PATTERN = /\b0x[0-9a-f]{1,64}\b/gi;

function inspectChainError(error: unknown): InspectedError {
  const texts: string[] = [];
  const felts = new Set<bigint>();
  const queue: unknown[] = [error];
  const visited = new Set<object>();

  while (queue.length > 0) {
    const current = queue.shift();
    if (typeof current === "string") {
      texts.push(current);
      for (const match of current.matchAll(HEX_FELT_PATTERN)) felts.add(BigInt(match[0]));
      continue;
    }
    if (!current || typeof current !== "object") continue;
    if (visited.has(current)) continue;
    visited.add(current);

    if (current instanceof Error) {
      queue.push(current.message);
      const cause = (current as Error & { cause?: unknown }).cause;
      if (cause !== undefined) queue.push(cause);
    }

    const record = current as Record<string, unknown>;
    for (const value of Object.values(record)) {
      if (value !== undefined && value !== null) queue.push(value);
    }
  }

  return { texts, felts };
}

function matchesCairoReason(inspected: InspectedError, reason: string): boolean {
  const needle = reason.toLowerCase();
  if (inspected.texts.some((text) => text.toLowerCase().includes(needle))) return true;
  if (reason.length <= 31) {
    const encoded = BigInt(shortString.encodeShortString(reason));
    if (inspected.felts.has(encoded)) return true;
  }
  return false;
}

export function mapOperatorChainError(error: unknown, options: OperatorChainErrorOptions): PlayerRequestError {
  if (error instanceof PlayerRequestError) return error;
  const inspected = inspectChainError(error);
  for (const reason of OPERATOR_INFRA_REASONS) {
    if (matchesCairoReason(inspected, reason)) return new PlayerRequestError(503, options.unavailable);
  }
  for (const rule of options.rules ?? []) {
    if (matchesCairoReason(inspected, rule.reason)) return new PlayerRequestError(rule.status, rule.code);
  }
  for (const rule of COMMON_CHAIN_REFUSALS) {
    if (matchesCairoReason(inspected, rule.reason)) return new PlayerRequestError(rule.status, rule.code);
  }
  for (const reason of INVALID_INPUT_REASONS) {
    if (matchesCairoReason(inspected, reason)) return new PlayerRequestError(400, options.invalid);
  }
  return new PlayerRequestError(503, options.unavailable);
}
