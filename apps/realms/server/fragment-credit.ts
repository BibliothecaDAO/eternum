import type { IdentityEnv } from "./env";
import { json } from "./http";
import {
  readCreditBody,
  readJsonBody,
  recordOperatorCredit,
  relayBodyOf,
  type OperatorCreditKind,
} from "./operator-credits";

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

interface SealGrant {
  chainId: string;
  gameId: number;
  realmsId: string;
}

type RelayAnswer = { entry: unknown } | { error: { status: number; code: string } };

export interface ValueOperatorPort {
  creditFragments(credit: unknown): Promise<RelayAnswer>;
  creditPack(credit: unknown): Promise<RelayAnswer>;
  grantDirectSeal(grant: unknown): Promise<RelayAnswer>;
  grantSeal(grant: unknown): Promise<RelayAnswer>;
}

const OPERATOR_CREDITS = {
  fragments: "creditFragments",
  pack: "creditPack",
  "direct-seal": "grantDirectSeal",
  seal: "grantSeal",
} as const satisfies Record<string, keyof ValueOperatorPort>;

const RECORDED_CREDITS = {
  fragments: "fragments",
  pack: "pack",
  "direct-seal": "seal",
} as const satisfies Partial<Record<keyof typeof OPERATOR_CREDITS, OperatorCreditKind>>;

export async function handleOperatorCredit(
  request: Request,
  env: Pick<IdentityEnv, "VALUE_RELAY" | "DB">,
  credit: string,
  now: () => number,
): Promise<Response> {
  if (request.method !== "POST" || !Object.hasOwn(OPERATOR_CREDITS, credit)) return json({ error: "not_found" }, 404);
  const operation = OPERATOR_CREDITS[credit as keyof typeof OPERATOR_CREDITS];
  const raw = await readJsonBody(request);
  if (!Object.hasOwn(RECORDED_CREDITS, credit)) return relayResponse(() => env.VALUE_RELAY[operation](raw));
  const body = readCreditBody(raw);
  if (!body) return json({ error: "invalid_operator_credit" }, 400);
  const response = await relayResponse(() => env.VALUE_RELAY[operation](relayBodyOf(raw)));
  if (response.ok)
    await recordOperatorCredit(env.DB, recordOf(credit as keyof typeof RECORDED_CREDITS, body, raw), now(), "done");
  return response;
}

const recordOf = (
  credit: keyof typeof RECORDED_CREDITS,
  body: NonNullable<ReturnType<typeof readCreditBody>>,
  raw: unknown,
) => {
  const { amount, packId } = raw as { amount?: unknown; packId?: unknown };
  return {
    ...body,
    kind: RECORDED_CREDITS[credit],
    amount: typeof amount === "number" ? amount : null,
    packId: typeof packId === "string" ? packId : null,
    codeKind: null,
  };
};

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
