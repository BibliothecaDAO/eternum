import type { IdentityEnv } from "./env";

export interface FragmentCredit {
  chainId: string;
  gameId: number;
  realmsId: string;
  id: string;
  amount: number;
}

export interface PackCredit {
  chainId: string;
  gameId: number;
  realmsId: string;
  id: string;
  packId: string;
}

export interface DirectSealGrant {
  chainId: string;
  gameId: number;
  realmsId: string;
  id: string;
}

export interface SealGrant {
  chainId: string;
  gameId: number;
  realmsId: string;
}

type RelayAnswer = { entry: unknown } | { error: { status: number; code: string } };

export interface ValueOperatorPort {
  creditFragments(credit: FragmentCredit): Promise<RelayAnswer>;
  creditPack(credit: PackCredit): Promise<RelayAnswer>;
  grantDirectSeal(grant: DirectSealGrant): Promise<RelayAnswer>;
  grantSeal(grant: SealGrant): Promise<RelayAnswer>;
}

export const creditFragmentsOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY">) =>
  (credit: FragmentCredit): Promise<Response> =>
    relayResponse(() => env.VALUE_RELAY.creditFragments(credit));

export const creditPackOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY">) =>
  (credit: PackCredit): Promise<Response> =>
    relayResponse(() => env.VALUE_RELAY.creditPack(credit));

export const grantDirectSealOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY">) =>
  (grant: DirectSealGrant): Promise<Response> =>
    relayResponse(() => env.VALUE_RELAY.grantDirectSeal(grant));

export const grantSealOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY">) =>
  (grant: SealGrant): Promise<Response> =>
    relayResponse(() => env.VALUE_RELAY.grantSeal(grant));

async function relayResponse(answer: () => Promise<RelayAnswer>): Promise<Response> {
  const result = await answer().catch(() => ({ error: { status: 503, code: "value_service_unavailable" } }));
  return "error" in result
    ? Response.json({ error: result.error.code }, { status: result.error.status })
    : Response.json(result.entry);
}

type PermanentRelayOutcome =
  | "unfulfilled_game_ended"
  | "unfulfilled_already_claimed"
  | "unfulfilled_already_held"
  | "unfulfilled_refused";

async function readRelayRefusalCode(response: Response): Promise<string | null> {
  if (response.status !== 400 && response.status !== 409) return null;
  const body = (await response
    .clone()
    .json()
    .catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string" ? body.error : "";
}

const TRANSIENT_RELAY_REFUSALS = new Set(["shard_chain_differs", "settlement_not_open"]);

export async function isPermanentRelayRefusal(response: Response): Promise<boolean> {
  const code = await readRelayRefusalCode(response);
  return code !== null && !TRANSIENT_RELAY_REFUSALS.has(code);
}

export async function permanentRelayRefusalOutcome(
  kind: "fragments" | "pack" | "seal",
  response: Response,
): Promise<PermanentRelayOutcome | null> {
  const code = await readRelayRefusalCode(response);
  if (code === null || TRANSIENT_RELAY_REFUSALS.has(code)) return null;
  if (code === "game_ended") return "unfulfilled_game_ended";
  if (kind === "pack" && code === "pack_already_claimed") return "unfulfilled_already_claimed";
  if (kind === "seal" && code === "seal_already_held") return "unfulfilled_already_held";
  return "unfulfilled_refused";
}
