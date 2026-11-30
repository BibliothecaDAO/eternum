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

export const creditFragmentsOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY" | "OPERATOR_TOKEN">) =>
  (credit: FragmentCredit): Promise<Response> =>
    env.VALUE_RELAY.fetch("https://value-relay/api/value/operator/fragments", {
      method: "POST",
      redirect: "manual",
      headers: { authorization: `Bearer ${env.OPERATOR_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify(credit),
    });

export const creditPackOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY" | "OPERATOR_TOKEN">) =>
  (credit: PackCredit): Promise<Response> =>
    env.VALUE_RELAY.fetch("https://value-relay/api/value/operator/pack", {
      method: "POST",
      redirect: "manual",
      headers: { authorization: `Bearer ${env.OPERATOR_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify(credit),
    });

export const grantDirectSealOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY" | "OPERATOR_TOKEN">) =>
  (grant: DirectSealGrant): Promise<Response> =>
    env.VALUE_RELAY.fetch("https://value-relay/api/value/operator/direct-seal", {
      method: "POST",
      redirect: "manual",
      headers: { authorization: `Bearer ${env.OPERATOR_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify(grant),
    });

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
