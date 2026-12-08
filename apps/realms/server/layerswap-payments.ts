import {
  isRevertedPayment,
  isSettledPayment,
  layerswapSourceOf,
  MAINNET_TOKENS,
  tokenPaidBy,
  type LayerswapSource,
  type PaymentReceipt,
} from "@realms-world/chain";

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
  createLayerswapSwap,
  LayerswapRefusal,
  readLayerswapSwap,
  type LayerswapRail,
  type LayerswapSwap,
} from "./layerswap";
import { keepRefusedPayment } from "./refused-payments";
import type { NamedGame, ReadShopEntitlements } from "./shop-game";
import { EXTERNAL_REFUND_TOKEN, QUOTE_SECONDS, UNSEEN_PAYMENT_SECONDS } from "./shop-quote";
import {
  deliverDirectShopFulfillments,
  targetOfRow,
  type DirectShopTargetKind,
  type ResolvedDirectPurchase,
} from "./shop-targets";
import { isSvixSigned, svixHeadersOf } from "./webhook-signatures";

const SWAP_LIFETIME_SECONDS = 6 * 3_600;
const WEBHOOK_BODY_BYTES = 65_536;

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
  txHash: string | null;
  receipt: string | null;
  refused: number;
  payer: string | null;
  paidUnits: string | null;
  refundToken: string;
}

const SWAP_COLUMNS = `q."id", q."owner", q."chain_id" AS "chainId", q."game_id" AS "gameId", q."fragments",
  q."target_kind" AS "targetKind", q."pack_id" AS "packId", q."gift", q."token", q."treasury", q."units",
  q."created_at" AS "createdAt", q."swap_id" AS "swapId", q."tx_hash" AS "txHash", q."receipt", q."refused",
  q."payer", q."paid_units" AS "paidUnits", ${EXTERNAL_REFUND_TOKEN} AS "refundToken"`;

export interface LayerswapBuyer {
  owner: string;
  game: NamedGame;
  purchase: ResolvedDirectPurchase;
}

interface LayerswapQuoteRequest extends LayerswapBuyer {
  source: LayerswapSource;
  sourceAddress: string;
}

const SOURCE_ADDRESS_PATTERNS = {
  evm: /^0x[0-9a-fA-F]{40}$/,
  solana: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
} as const satisfies Record<LayerswapSource["family"], RegExp>;

const isSourceAddress = (source: LayerswapSource, address: unknown): address is string =>
  typeof address === "string" && SOURCE_ADDRESS_PATTERNS[source.family].test(address);

export async function handleLayerswapQuote(
  world: LayerswapWorld,
  buyer: LayerswapBuyer,
  body: Record<string, unknown>,
): Promise<Response> {
  if (!world.layerswap) return json({ error: "rail_disabled" }, 503);
  const source = layerswapSourceOf(body.sourceNetwork, body.sourceToken);
  if (!source) return json({ error: "unsupported_token" }, 400);
  if (!isSourceAddress(source, body.sourceAddress)) return json({ error: "invalid_source_address" }, 400);
  return quoteLayerswapPurchase(world, world.layerswap, { ...buyer, source, sourceAddress: body.sourceAddress });
}

async function quoteLayerswapPurchase(
  world: LayerswapWorld,
  rail: ConfiguredRail,
  asked: LayerswapQuoteRequest,
): Promise<Response> {
  const swap = await openSwap(rail, asked);
  if (swap instanceof Response) return swap;
  const quote = await recordLayerswapQuote(world, rail.receiver, asked, swap);
  return json({
    fragments: asked.purchase.responseFragments,
    cents: asked.purchase.cents,
    ...(asked.purchase.targetKind !== "fragments" ? { target: asked.purchase.target } : {}),
    quote: {
      id: quote.id,
      rail: "layerswap",
      swapId: swap.id,
      receiveUnits: swap.minReceiveUnits.toString(),
      depositActions: swap.depositActions,
      expiresAt: quote.expiresAt,
    },
  });
}

async function openSwap(rail: ConfiguredRail, asked: LayerswapQuoteRequest): Promise<LayerswapSwap | Response> {
  try {
    return await createLayerswapSwap(
      rail,
      { source: asked.source, cents: asked.purchase.cents, sourceAddress: asked.sourceAddress },
      rail.fetch,
    );
  } catch (error) {
    if (error instanceof LayerswapRefusal) return json({ error: "route_refused", code: error.code }, 422);
    console.error("[shop] layerswap could not open a swap", asked.source.network, asked.source.token, error);
    return json({ error: "layerswap_unavailable" }, 503);
  }
}

async function recordLayerswapQuote(
  world: LayerswapWorld,
  receiver: string,
  asked: LayerswapQuoteRequest,
  swap: LayerswapSwap,
) {
  const now = world.now();
  const quote = { id: crypto.randomUUID(), expiresAt: now + QUOTE_SECONDS };
  await world.db
    .prepare(
      `INSERT INTO "external_payment_quotes" ("id", "owner", "chain_id", "game_id", "fragments", "target_kind", "pack_id",
       "gift", "cents", "rail", "token", "treasury", "units", "expires_at", "created_at", "swap_id", "source_network",
       "source_token") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'layerswap', ?, ?, ?, ?, ?, ?, ?, ?)`,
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
