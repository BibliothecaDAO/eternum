import {
  isRevertedPayment,
  isSettledPayment,
  isLayerswapWalletFamily,
  layerswapSourcesOf,
  MAINNET_TOKENS,
  tokenPaidBy,
  type LayerswapRoute,
  type LayerswapWalletFamily,
  type PaymentReceipt,
} from "@realms-world/chain";

import type { IdentityAuth } from "./auth";
import { recordExternalPurchase } from "./external-purchases";
import type { FragmentCredit } from "./fragment-credit";
import {
  deliverFragmentCredits,
  paymentStatusResponse,
  settlePurchaseOutcome,
  transactionSpelling,
  type PaymentOutcome,
} from "./fragment-payments";
import { json, readBody } from "./http";
import {
  authorizeLayerswapDeposit,
  createLayerswapSwap,
  LayerswapRefusal,
  readLayerswapSources,
  readLayerswapSwap,
  type LayerswapRail,
  type LayerswapSwap,
  type PayingWallet,
  type SourceChoice,
  type SourceRead,
} from "./layerswap";
import { keepRefusedPayment } from "./refused-payments";
import { signedInRealmsId } from "./session";
import type { NamedGame, ReadShopEntitlements } from "./shop-game";
import { EXTERNAL_REFUND_TOKEN, QUOTE_SECONDS, SOLANA_BLOCKHASH_SECONDS, UNSEEN_PAYMENT_SECONDS } from "./shop-quote";
import {
  deliverDirectShopFulfillments,
  targetOfRow,
  type DirectShopTargetKind,
  type ResolvedDirectPurchase,
} from "./shop-targets";
import { isSvixSigned, svixHeadersOf } from "./webhook-signatures";

const SWAP_LIFETIME_SECONDS = 6 * 3_600;
const WEBHOOK_BODY_BYTES = 65_536;
const AUTHORIZATION_BODY_BYTES = 1_024;

type ConfiguredRail = LayerswapRail & { fetch?: typeof fetch };

export interface LayerswapWorld {
  db: D1Database;
  layerswap: ConfiguredRail | null;
  readReceipt: (transactionHash: string) => Promise<{ receipt: PaymentReceipt; timestamp: number } | null>;
  readEntitlements: ReadShopEntitlements;
  creditFragments: (credit: FragmentCredit) => Promise<Response>;
  creditPack?: Parameters<typeof deliverDirectShopFulfillments>[0]["creditPack"];
  grantDirectSeal?: Parameters<typeof deliverDirectShopFulfillments>[0]["grantDirectSeal"];
  mintGiftCode?: Parameters<typeof deliverDirectShopFulfillments>[0]["mintGiftCode"];
  now: () => number;
}

interface SwapQuote {
  id: string;
  owner: string | null;
  chainId: string;
  gameId: number;
  fragments: number;
  targetKind: DirectShopTargetKind;
  packId: string | null;
  gift: number;
  token: string;
  treasury: string;
  units: string;
  createdAt: number;
  swapId: string;
  sourceAddress: string | null;
  txHash: string | null;
  receipt: string | null;
  refused: number;
  payer: string | null;
  paidUnits: string | null;
  refundToken: string;
}

const SWAP_COLUMNS = `q."id", q."owner", q."chain_id" AS "chainId", q."game_id" AS "gameId", q."fragments",
  q."target_kind" AS "targetKind", q."pack_id" AS "packId", q."gift", q."token", q."treasury", q."units",
  q."created_at" AS "createdAt", q."swap_id" AS "swapId", q."source_address" AS "sourceAddress", q."tx_hash" AS "txHash", q."receipt", q."refused",
  q."payer", q."paid_units" AS "paidUnits", ${EXTERNAL_REFUND_TOKEN} AS "refundToken"`;

export interface LayerswapBuyer {
  owner: string;
  game: NamedGame;
  purchase: ResolvedDirectPurchase;
}

export interface SourceWallet {
  family: LayerswapWalletFamily;
  sourceAddress: string;
}

interface LayerswapQuoteRequest extends LayerswapBuyer, SourceWallet {
  source: LayerswapRoute;
}

type ChosenSwap = LayerswapQuoteRequest & SourceChoice;

const SOURCE_ADDRESS_PATTERNS = {
  evm: /^0x[0-9a-fA-F]{40}$/,
  solana: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
} as const satisfies Record<LayerswapWalletFamily, RegExp>;

const QUOTE_SECONDS_OF = {
  evm: QUOTE_SECONDS,
  solana: SOLANA_BLOCKHASH_SECONDS,
} as const satisfies Record<LayerswapWalletFamily, number>;

export function sourceWalletOf(body: Record<string, unknown>): SourceWallet | Response {
  const family = body.family;
  if (!isLayerswapWalletFamily(family)) return json({ error: "unsupported_token" }, 400);
  const sourceAddress = body.sourceAddress;
  if (typeof sourceAddress !== "string" || !SOURCE_ADDRESS_PATTERNS[family].test(sourceAddress))
    return json({ error: "invalid_source_address" }, 400);
  return { family, sourceAddress };
}

export async function readWalletSources(
  rail: ConfiguredRail,
  wallet: SourceWallet,
  cents: number,
): Promise<SourceRead[]> {
  return readLayerswapSources(rail, payingWalletOf(wallet, cents), layerswapSourcesOf(wallet.family), rail.fetch);
}

export async function handleLayerswapQuote(
  world: LayerswapWorld,
  buyer: LayerswapBuyer,
  body: Record<string, unknown>,
): Promise<Response> {
  if (!world.layerswap) return json({ error: "rail_disabled" }, 503);
  const wallet = sourceWalletOf(body);
  if (wallet instanceof Response) return wallet;
  const source = layerswapSourceOf(wallet.family, body.source);
  if (!source) return json({ error: "unsupported_token" }, 400);
  return quoteLayerswapPurchase(world, world.layerswap, { ...buyer, ...wallet, source });
}

const payingWalletOf = (wallet: SourceWallet, cents: number): PayingWallet => ({
  family: wallet.family,
  address: wallet.sourceAddress,
  cents,
});

const layerswapSourceOf = (family: LayerswapWalletFamily, asked: unknown): LayerswapRoute | null => {
  if (typeof asked !== "object" || asked === null) return null;
  const { network, token } = asked as Record<string, unknown>;
  return layerswapSourcesOf(family).find((source) => source.network === network && source.token === token) ?? null;
};

async function quoteLayerswapPurchase(
  world: LayerswapWorld,
  rail: ConfiguredRail,
  asked: LayerswapQuoteRequest,
): Promise<Response> {
  const chosen = await chooseSource(rail, asked);
  if (chosen instanceof Response) return chosen;
  const swap = await openSwap(rail, chosen);
  if (swap instanceof Response) return swap;
  const quote = await recordLayerswapQuote(world, rail.receiver, chosen, swap);
  return json({
    fragments: asked.purchase.responseFragments,
    cents: asked.purchase.cents,
    ...(asked.purchase.targetKind !== "fragments" ? { target: asked.purchase.target } : {}),
    quote: {
      id: quote.id,
      rail: "layerswap",
      swapId: swap.id,
      source: { network: chosen.source.network, token: chosen.source.token },
      receiveUnits: swap.minReceiveUnits.toString(),
      depositActions: swap.depositActions,
      expiresAt: quote.expiresAt,
    },
  });
}

async function chooseSource(rail: ConfiguredRail, asked: LayerswapQuoteRequest): Promise<ChosenSwap | Response> {
  const wallet = payingWalletOf(asked, asked.purchase.cents);
  const [read] = await readLayerswapSources(rail, wallet, [asked.source], rail.fetch).catch((error: unknown) => {
    console.error("[shop] layerswap networks could not be read", error);
    return ["unread" as const];
  });
  if (read === "unread" || read === undefined) return json({ error: "layerswap_unavailable" }, 503);
  if (read === null) return json({ error: "wallet_short" }, 409);
  return { ...asked, source: read.source, amount: read.amount, gasless: read.gasless };
}

async function openSwap(rail: ConfiguredRail, chosen: ChosenSwap): Promise<LayerswapSwap | Response> {
  try {
    return await createLayerswapSwap(
      rail,
      { source: chosen.source, amount: chosen.amount, gasless: chosen.gasless, sourceAddress: chosen.sourceAddress },
      rail.fetch,
    );
  } catch (error) {
    if (error instanceof LayerswapRefusal) return json({ error: "route_refused", code: error.code }, 422);
    console.error("[shop] layerswap could not open a swap", chosen.source.network, chosen.source.token, error);
    return json({ error: "layerswap_unavailable" }, 503);
  }
}

async function recordLayerswapQuote(world: LayerswapWorld, receiver: string, asked: ChosenSwap, swap: LayerswapSwap) {
  const now = world.now();
  const quote = { id: crypto.randomUUID(), expiresAt: now + QUOTE_SECONDS_OF[asked.family] };
  await world.db
    .prepare(
      `INSERT INTO "external_payment_quotes" ("id", "owner", "chain_id", "game_id", "fragments", "target_kind", "pack_id",
       "gift", "cents", "rail", "token", "treasury", "units", "expires_at", "created_at", "swap_id", "source_network",
       "source_token", "source_address") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'layerswap', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      quote.id,
      asked.owner,
      asked.game.chainId,
      asked.game.gameId,
      asked.purchase.fragments,
      asked.purchase.targetKind,
      asked.purchase.packId,
      asked.purchase.gift ? 1 : 0,
      asked.purchase.cents,
      MAINNET_TOKENS.usdc.address,
      receiver,
      swap.minReceiveUnits.toString(),
      quote.expiresAt,
      now,
      swap.id,
      asked.source.network,
      asked.source.token,
      asked.sourceAddress,
    )
    .run();
  return quote;
}

export async function handleLayerswapQuoteStatus(
  world: LayerswapWorld,
  owner: string,
  quoteId: string,
): Promise<Response | null> {
  const quote = await swapQuoteWhere(world.db, `q."id" = ?`, quoteId);
  if (!quote) return null;
  if (quote.owner !== owner) return json({ error: "unknown_quote" }, 404);
  return answerForSwap(world.db, world.layerswap ? await settledOrAsRecorded(world, world.layerswap, quote) : quote);
}

export async function handleLayerswapAuthorize(
  request: Request,
  auth: IdentityAuth,
  world: LayerswapWorld,
): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!world.layerswap) return json({ error: "rail_disabled" }, 503);
  const owner = await signedInRealmsId(request, auth);
  if (typeof owner !== "string") return owner;
  const body = await readAuthorization(request);
  if (!body) return json({ error: "invalid_authorization" }, 400);
  const quote = await swapQuoteWhere(world.db, `q."id" = ?`, body.quoteId);
  if (!quote || quote.owner !== owner || !quote.sourceAddress) return json({ error: "unknown_quote" }, 404);
  if (quote.txHash || quote.refused) return json({ error: "quote_paid" }, 409);
  return forwardAuthorization(world.layerswap, quote.swapId, {
    signature: body.signature,
    signer: quote.sourceAddress,
  });
}

async function forwardAuthorization(
  rail: ConfiguredRail,
  swapId: string,
  authorization: { signature: string; signer: string },
): Promise<Response> {
  try {
    await authorizeLayerswapDeposit(rail, swapId, authorization, rail.fetch);
    return json({ state: "awaiting" });
  } catch (error) {
    if (error instanceof LayerswapRefusal) return json({ error: "payment_refused", code: error.code }, 422);
    console.error("[shop] layerswap did not take a deposit authorization", swapId, error);
    return json({ error: "layerswap_unavailable" }, 503);
  }
}

const EVM_SIGNATURE_PATTERN = /^0x(?:[0-9a-fA-F]{2}){65,}$/;

async function readAuthorization(request: Request): Promise<{ quoteId: string; signature: string } | null> {
  const body = await readBody(request, AUTHORIZATION_BODY_BYTES)
    .then((text) => JSON.parse(text) as unknown)
    .catch(() => null);
  if (typeof body !== "object" || body === null) return null;
  const { quoteId, signature } = body as Record<string, unknown>;
  if (typeof quoteId !== "string" || typeof signature !== "string" || !EVM_SIGNATURE_PATTERN.test(signature))
    return null;
  return { quoteId, signature };
}

export async function handleLayerswapWebhook(request: Request, world: LayerswapWorld): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const rail = world.layerswap;
  if (!rail?.webhookSecret) return json({ error: "rail_disabled" }, 503);
  const body = await readBody(request, WEBHOOK_BODY_BYTES).catch(() => null);
  if (body === null || !(await isSvixSigned(rail.webhookSecret, svixHeadersOf(request.headers), body, world.now())))
    return json({ error: "invalid_signature" }, 401);
  const swapId = swapIdOf(body);
  const quote = swapId ? await swapQuoteWhere(world.db, `q."swap_id" = ?`, swapId) : null;
  if (!quote) return json({ ok: true });
  try {
    await settleSwapQuote(world, rail, quote);
    return json({ ok: true });
  } catch (error) {
    console.warn("[shop] a layerswap swap is settled on its next notice", quote.swapId, error);
    return json({ error: "layerswap_unavailable" }, 503);
  }
}

export async function settleLayerswapPayments(world: LayerswapWorld) {
  if (!world.layerswap) return;
  for (const quote of await unsettledSwapQuotes(world.db, world.now()))
    await settledOrAsRecorded(world, world.layerswap, quote);
}

const settledOrAsRecorded = (world: LayerswapWorld, rail: ConfiguredRail, quote: SwapQuote) =>
  settleSwapQuote(world, rail, quote).catch((error: unknown) => {
    console.warn("[shop] a layerswap swap is settled on the next minute", quote.swapId, error);
    return quote;
  });

async function settleSwapQuote(world: LayerswapWorld, rail: ConfiguredRail, quote: SwapQuote): Promise<SwapQuote> {
  if (quote.refused || (await outcomeOf(world.db, quote))) return quote;
  const claimed = quote.txHash ? quote : await claimDeliveredSwap(world, rail, quote);
  if (!claimed.txHash || claimed.refused) return claimed;
  const delivered = await world.readReceipt(claimed.txHash);
  if (delivered && isRevertedPayment(delivered.receipt)) return refuseAndKeep(world, claimed, claimed.txHash);
  if (!delivered || !isSettledPayment(delivered.receipt)) return claimed;
  const paidUnits = tokenPaidBy(delivered.receipt, {
    token: claimed.token,
    treasury: claimed.treasury,
    payers: "anyone",
  });
  if (paidUnits < BigInt(claimed.units)) return refuseAndKeep(world, claimed, claimed.txHash);
  return creditSwapQuote(world, claimed, paidUnits);
}

async function claimDeliveredSwap(world: LayerswapWorld, rail: ConfiguredRail, quote: SwapQuote): Promise<SwapQuote> {
  const progress = await readLayerswapSwap(rail, quote.swapId, rail.fetch);
  if (progress.state === "open") return quote;
  const outputHash = progress.outputHash && transactionSpelling(progress.outputHash);
  if (!outputHash || (await isOutputClaimedElsewhere(world.db, quote, outputHash))) {
    await closing(world.db, quote).run();
    return { ...quote, refused: 1 };
  }
  await world.db
    .prepare(
      `UPDATE "external_payment_quotes" SET "tx_hash" = ?, "receipt" = ?, "payer" = ? WHERE "id" = ? AND "tx_hash" IS NULL`,
    )
    .bind(outputHash, `layerswap:${outputHash}`, progress.payer, quote.id)
    .run();
  return (await swapQuoteWhere(world.db, `q."id" = ?`, quote.id))!;
}

const closing = (db: D1Database, quote: SwapQuote) =>
  db.prepare(`UPDATE "external_payment_quotes" SET "refused" = 1 WHERE "id" = ?`).bind(quote.id);

const isOutputClaimedElsewhere = async (db: D1Database, quote: SwapQuote, outputHash: string) =>
  (await db
    .prepare(`SELECT 1 AS "hit" FROM "external_payment_quotes" WHERE "tx_hash" = ? AND "id" <> ?`)
    .bind(outputHash, quote.id)
    .first<number>("hit")) === 1;

async function refuseAndKeep(world: LayerswapWorld, quote: SwapQuote, txHash: string): Promise<SwapQuote> {
  await world.db.batch([
    keepRefusedPayment(world.db, {
      rail: "layerswap",
      receipt: quote.receipt!,
      txHash,
      owner: quote.owner,
      now: world.now(),
    }),
    closing(world.db, quote),
  ]);
  return { ...quote, refused: 1 };
}

async function creditSwapQuote(world: LayerswapWorld, quote: SwapQuote, paidUnits: bigint): Promise<SwapQuote> {
  const receipt = quote.receipt!;
  const outcome: PaymentOutcome = await settlePurchaseOutcome(world.db, {
    owner: quote.owner,
    createdAt: quote.createdAt,
    expired: false,
    paidEnough: true,
    targetKind: quote.targetKind,
    packId: quote.packId,
    gift: quote.gift === 1,
    chainId: quote.chainId,
    gameId: quote.gameId,
    receipt,
    readEntitlements: world.readEntitlements,
  });
  await recordExternalPurchase(
    world.db,
    "layerswap",
    quote,
    { payer: quote.payer, paidUnits },
    outcome,
    receipt,
    world.now(),
  );
  if (outcome === "fragments") await deliverFragmentCredits(world, receipt);
  if (outcome === "pack" || outcome === "seal") await deliverDirectShopFulfillments(world, receipt);
  return { ...quote, paidUnits: paidUnits.toString() };
}

const answerForSwap = (db: D1Database, quote: SwapQuote) => {
  if (!quote.txHash) return quote.refused ? json({ error: "swap_returned" }, 409) : json({ state: "awaiting" }, 202);
  return paymentStatusResponse(db, {
    receipt: quote.receipt,
    refused: Boolean(quote.refused),
    fragments: quote.fragments,
    target: quote.targetKind !== "fragments" ? targetOfRow(quote) : undefined,
    refund: { token: quote.refundToken, wei: quote.paidUnits },
  });
};

const outcomeOf = (db: D1Database, quote: SwapQuote) =>
  quote.receipt
    ? db.prepare(`SELECT "outcome" FROM "store_receipts" WHERE "receipt" = ?`).bind(quote.receipt).first("outcome")
    : Promise.resolve(null);

const swapQuoteWhere = (db: D1Database, condition: string, value: string) =>
  db
    .prepare(`SELECT ${SWAP_COLUMNS} FROM "external_payment_quotes" q WHERE q."rail" = 'layerswap' AND ${condition}`)
    .bind(value)
    .first<SwapQuote>();

const unsettledSwapQuotes = async (db: D1Database, now: number) =>
  (
    await db
      .prepare(
        `SELECT ${SWAP_COLUMNS} FROM "external_payment_quotes" q WHERE q."rail" = 'layerswap' AND q."refused" = 0
         AND ((q."receipt" IS NULL AND q."created_at" >= ?)
           OR (q."receipt" IS NOT NULL AND NOT EXISTS (SELECT 1 FROM "store_receipts" r WHERE r."receipt" = q."receipt")))`,
      )
      .bind(now - SWAP_LIFETIME_SECONDS - UNSEEN_PAYMENT_SECONDS)
      .all<SwapQuote>()
  ).results;

const swapIdOf = (body: string): string | null => {
  try {
    const { id } = JSON.parse(body) as { id?: unknown };
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
};
