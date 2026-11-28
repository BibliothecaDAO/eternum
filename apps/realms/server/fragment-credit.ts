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
