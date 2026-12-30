/**
 * Why the shard's stamping RPC refused a play before the node took it. The RPC sends the reason as its -32010 answer's
 * `data.reason`; the player's client names it. Each reason is a rule the player's own client could have met, never a
 * detail of the box.
 */
export const PLAY_REFUSALS = {
  "in-flight": "Another of your actions was still being sent. Try again.",
  nonce: "Another action from this account was sent first, perhaps from another tab. Try again.",
  deadline: "The shard took too long to accept this action. Try again.",
  stamp: "The shard could not seal this action. Try again.",
  validation: "The shard does not accept this action from this account.",
  unavailable: "The shard could not reach its node. Try again.",
  unreached: "The game lost its connection to the shard, so this action was not sent. Try again.",
  dropped: "The shard dropped this action, so it did not happen. Try again.",
} as const;

export type PlayRefusalReason = keyof typeof PLAY_REFUSALS;

/**
 * How many of a player's plays the shard holds at once: the one at its account's current nonce and those just after
 * it. The client numbers its plays and never has more than this many sent and not yet included.
 */
export const PLAYS_IN_FLIGHT = 4;

export const SHARD_RPC_DEADLINE_MS = 15_000;

/** The RPC's code for a play it refused before forwarding. */
export const PLAY_REFUSED_CODE = -32010;

const isPlayRefusalReason = (value: unknown): value is PlayRefusalReason =>
  typeof value === "string" && Object.hasOwn(PLAY_REFUSALS, value);

/** The reason a refusal names, read from the RPC error as starknet.js wraps it (or bare); undefined when it names none. */
export function playRefusalReasonOf(error: unknown): PlayRefusalReason | undefined {
  const candidate = error as { code?: unknown; data?: unknown; baseError?: { code?: unknown; data?: unknown } } | null;
  const answer = candidate?.baseError ?? candidate;
  if (answer?.code !== PLAY_REFUSED_CODE) return undefined;
  const reason = (answer.data as { reason?: unknown } | undefined)?.reason;
  return isPlayRefusalReason(reason) ? reason : undefined;
}
