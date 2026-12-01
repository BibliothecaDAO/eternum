import type { CosignRequest, Cosignature, RacePayTerms, RacePostTerms } from "@realms-world/value-ledger";
import type { Withdrawal } from "./ports";

export interface PayoutCosigner {
  pay(withdrawal: Withdrawal, wallet: string): Promise<Cosignature>;
}
export interface RaceCosigner {
  postRace(terms: Omit<RacePostTerms, "kind">): Promise<Cosignature>;
  payRace(terms: Omit<RacePayTerms, "kind">): Promise<Cosignature>;
}
export const PERMANENT_COSIGNER_REFUSALS = ["cosigner_account_identity_changed", "cosigner_wallet_differs"] as const;
export type PermanentCosignerRefusal = (typeof PERMANENT_COSIGNER_REFUSALS)[number];
export class CosignerRefusal extends Error {
  constructor(readonly reason: PermanentCosignerRefusal) {
    super(reason);
  }
}
export class CosignerWait extends Error {
  static readonly reason = "cosigner_wallet_change_waiting";
  constructor() {
    super(CosignerWait.reason);
  }
}
export const permanentRefusalOf = (reason: unknown) =>
  PERMANENT_COSIGNER_REFUSALS.find((permanent) => permanent === reason) ?? null;
export function cosignerClient(
  url: string,
  token: string,
  network: typeof fetch = fetch,
): PayoutCosigner & RaceCosigner {
  if (new URL(url).protocol !== "https:" || !token) throw new Error("cosigner_configuration_invalid");
  const sign = async (terms: CosignRequest): Promise<Cosignature> => {
    const response = await network(new URL("/sign", url), {
      method: "POST",
      redirect: "manual",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(terms),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw await refusalOf(response);
    const result = (await response.json()) as Cosignature;
    if (
      !result ||
      typeof result.r !== "string" ||
      typeof result.s !== "string" ||
      BigInt(result.r) <= 0n ||
      BigInt(result.s) <= 0n
    )
      throw new Error("cosigner_signature_invalid");
    return { r: result.r, s: result.s };
  };
  return {
    pay: (withdrawal, wallet) =>
      sign({
        kind: "pay",
        shard: withdrawal.chainId,
        season: withdrawal.seasonId,
        claim: withdrawal.transactionHash,
        wallet,
        amount: withdrawal.amount,
        rank: withdrawal.prizeRank,
        count: withdrawal.prizeCount,
      }),
    postRace: (terms) => sign({ kind: "race-post", ...terms }),
    payRace: (terms) => sign({ kind: "race-pay", ...terms }),
  };
}

async function refusalOf(response: Response) {
  const body =
    response.status === 409 ? ((await response.json().catch(() => null)) as { error?: unknown } | null) : null;
  if (body?.error === CosignerWait.reason) return new CosignerWait();
  const reason = permanentRefusalOf(body?.error);
  return reason ? new CosignerRefusal(reason) : new Error("cosigner_unavailable");
}
