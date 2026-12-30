import { isShopRelayRefusal } from "@realms-world/identity";
import type { nativeOffers } from "../../../contracts/l3/world-native/schema/balance.gen";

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
  boonDay?: number;
}

export type FirstPurchaseGift = Pick<PackCredit, "chainId" | "gameId" | "realmsId">;

export interface DirectSealGrant {
  chainId: string;
  gameId: number;
  realmsId: string;
  id: string;
}

export interface StarknetWalletGrant {
  chainId: string;
  gameId: number;
  realmsId: string;
}

export interface DeviceRemoval {
  chainId: string;
  account: string;
  deviceKey: string;
  signature: [string, string];
}

export interface DeviceJoin {
  chainId: string;
  realmsId: string;
  deviceKey: string;
  signature: [string, string];
}

type RelayAnswer = { entry: unknown } | { error: { status: number; code: string } };

export interface ValueOperatorPort {
  creditFragments(credit: unknown): Promise<RelayAnswer>;
  creditPack(credit: unknown): Promise<RelayAnswer>;
  grantDirectSeal(grant: unknown): Promise<RelayAnswer>;
  carryGlory(carry: unknown): Promise<RelayAnswer>;
  grantSkin(grant: unknown): Promise<RelayAnswer>;
  grantStarknetWallet(grant: unknown): Promise<RelayAnswer>;
  removeDevice(removal: DeviceRemoval): Promise<RelayAnswer>;
  joinDevice(join: DeviceJoin): Promise<RelayAnswer>;
  takesDevices(chainId: string): Promise<boolean>;
}

const OPERATOR_CREDITS = {
  fragments: "creditFragments",
  pack: "creditPack",
  "direct-seal": "grantDirectSeal",
} as const satisfies Record<string, Exclude<keyof ValueOperatorPort, "takesDevices">>;

const RECORDED_CREDITS = {
  fragments: "fragments",
  pack: "pack",
  "direct-seal": "seal",
} as const satisfies Record<keyof typeof OPERATOR_CREDITS, OperatorCreditKind>;

const accountDeletedAnswer = async (db: D1Database, raw: unknown): Promise<Response | null> => {
  const realmsId = (raw as { realmsId?: unknown } | null)?.realmsId;
  if (typeof realmsId !== "string") return null;
  const deletion = await db
    .prepare(`SELECT 1 AS held FROM "account_deletions" WHERE "realms_id" = ?`)
    .bind(realmsId)
    .first();
  return deletion && json({ error: "account_deleted" }, 410);
};

export async function handleOperatorCredit(
  request: Request,
  env: Pick<IdentityEnv, "VALUE_RELAY" | "DB">,
  credit: string,
  now: () => number,
): Promise<Response> {
  if (request.method !== "POST" || !Object.hasOwn(OPERATOR_CREDITS, credit)) return json({ error: "not_found" }, 404);
  const operation = OPERATOR_CREDITS[credit as keyof typeof OPERATOR_CREDITS];
  const raw = await readJsonBody(request);
  const body = readCreditBody(raw);
  if (!body) return json({ error: "invalid_operator_credit" }, 400);
  const deleted = await accountDeletedAnswer(env.DB, body);
  if (deleted) return deleted;
  const response = await relayResponse(() => env.VALUE_RELAY[operation](relayBodyOf(raw)));
  if (response.ok)
    await recordOperatorCredit(env.DB, recordOf(credit as keyof typeof RECORDED_CREDITS, body, raw), now(), "done");
  return response;
}

const relayCarry =
  (operation: "carryGlory" | "grantSkin") =>
  async (request: Request, env: Pick<IdentityEnv, "VALUE_RELAY" | "DB">): Promise<Response> => {
    if (request.method !== "POST") return json({ error: "not_found" }, 404);
    const raw = await readJsonBody(request);
    return (await accountDeletedAnswer(env.DB, raw)) ?? relayResponse(() => env.VALUE_RELAY[operation](raw));
  };

export const handleGloryCarry = relayCarry("carryGlory");

export const handleSkinGrant = relayCarry("grantSkin");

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
  ({ chainId, gameId, realmsId, id, amount }: FragmentCredit): Promise<Response> =>
    relayResponse(() => env.VALUE_RELAY.creditFragments({ chainId, gameId, realmsId, id, amount }));

export const creditPackOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY">) =>
  ({ chainId, gameId, realmsId, id, packId, boonDay }: PackCredit): Promise<Response> =>
    relayResponse(() =>
      env.VALUE_RELAY.creditPack({
        chainId,
        gameId,
        realmsId,
        id,
        packId,
        ...(boonDay === undefined ? {} : { boonDay }),
      }),
    );

const FIRST_PURCHASE_GIFT = "FirstPurchaseGift" satisfies keyof typeof nativeOffers;

export const creditFirstPurchaseGiftOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY">) =>
  (gift: FirstPurchaseGift): Promise<Response> =>
    creditPackOf(env)({ ...gift, id: `first-purchase:${gift.realmsId}`, packId: FIRST_PURCHASE_GIFT });

export const grantDirectSealOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY">) =>
  ({ chainId, gameId, realmsId, id }: DirectSealGrant): Promise<Response> =>
    relayResponse(() => env.VALUE_RELAY.grantDirectSeal({ chainId, gameId, realmsId, id }));

export const grantStarknetWalletOf =
  (env: Pick<IdentityEnv, "VALUE_RELAY">) =>
  ({ chainId, gameId, realmsId }: StarknetWalletGrant): Promise<Response> =>
    relayResponse(() => env.VALUE_RELAY.grantStarknetWallet({ chainId, gameId, realmsId }));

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

const isFinalRelayRefusal = (code: string | null): code is string =>
  code !== null && (isShopRelayRefusal(code) || code.startsWith("invalid_"));

export const isAlreadyCredited = async (response: Response): Promise<boolean> =>
  (await readRelayRefusalCode(response)) === "already_credited";

export async function isPermanentRelayRefusal(response: Response): Promise<boolean> {
  return isFinalRelayRefusal(await readRelayRefusalCode(response));
}

export async function permanentRelayRefusalOutcome(
  kind: "fragments" | "pack" | "seal",
  response: Response,
): Promise<PermanentRelayOutcome | null> {
  const code = await readRelayRefusalCode(response);
  if (!isFinalRelayRefusal(code)) return null;
  if (code === "game_ended") return "unfulfilled_game_ended";
  if (kind === "pack" && code === "pack_already_claimed") return "unfulfilled_already_claimed";
  if (kind === "seal" && code === "seal_already_held") return "unfulfilled_already_held";
  return "unfulfilled_refused";
}
