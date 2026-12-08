import { layerswapSourceOf, MAINNET_TOKENS, type LayerswapSource } from "@realms-world/chain";

import { json } from "./http";
import { createLayerswapSwap, LayerswapRefusal, type LayerswapRail, type LayerswapSwap } from "./layerswap";
import type { NamedGame } from "./shop-game";
import { QUOTE_SECONDS } from "./shop-quote";
import type { ResolvedDirectPurchase } from "./shop-targets";

export interface LayerswapWorld {
  db: D1Database;
  layerswap: (LayerswapRail & { fetch?: typeof fetch }) | null;
  now: () => number;
}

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
  rail: LayerswapRail & { fetch?: typeof fetch },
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

async function openSwap(
  rail: LayerswapRail & { fetch?: typeof fetch },
  asked: LayerswapQuoteRequest,
): Promise<LayerswapSwap | Response> {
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
