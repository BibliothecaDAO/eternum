import {
  assertAllowedEvmPaymentChain,
  directRailTokensOf,
  EVM_NATIVE_TOKEN,
  EVM_PAYMENT_NETWORKS,
  EXTERNAL_PAY_TOKENS,
  evmPaymentRail,
  solanaPaymentRail,
  type AllowedEvmPaymentChainId,
  type EvmPaymentRail,
  type ExternalPayToken,
  type ExternalPayTokenKey,
  type SolanaPaymentRail,
  type WalletPayNetwork,
  type WalletPayToken,
} from "@realms-world/chain";
import type { PurchaseRail } from "@realms-world/identity";

import type { IdentityAuth } from "./auth";
import { evmRpcUrlOf, layerswapRailOf, solanaRpcUrlOf, type IdentityEnv } from "./env";
import {
  ethWeiFor,
  ETH_QUOTE_TAG,
  EVM_MIN_CONFIRMATIONS,
  evmQuoteCalldataSuffix,
  isEvmTransactionClaimable,
  isNativeEth,
  normalizeEvmTxHash,
  readEthUsd,
  readEvmQuoteNamer,
  readEvmTransfer,
  readEvmTreasuryPayments,
  taggedEthQuote,
  type EvmTransferVerification,
} from "./evm-payments";
import {
  creditFragmentsOf,
  creditPackOf,
  grantDirectSealOf,
  type DirectSealGrant,
  type FragmentCredit,
  type PackCredit,
} from "./fragment-credit";
import {
  deliverFragmentCredits,
  PAYMENT_BODY_BYTES,
  paymentStatusResponse,
  settlePurchaseOutcome,
  type ExternalProduct,
  type PaymentOutcome,
} from "./fragment-payments";
import { json, readBody } from "./http";
import { ekuboQuote, quoteLordsWei, type LordsQuoteReader } from "./lords-price";
import { keepRefusedPayment } from "./refused-payments";
import {
  isInPaymentWindow,
  isPaidInQuoteTime,
  QUOTE_SECONDS,
  SOLANA_BLOCKHASH_SECONDS,
  UNSEEN_PAYMENT_SECONDS,
  type TokenUnitsReader,
} from "./shop-quote";
import { giftCodeMinterOf, type BoughtGift } from "./seal-codes";
import { claimUnreported, openQuotesOf, type UnreportedRail } from "./unreported-payments";
import {
  authorizeShop,
  namedGame,
  shopEntitlementsOf,
  type NamedGame,
  type ReadShopEntitlements,
  type ShopAccess,
} from "./shop-game";
import {
  deliverDirectShopFulfillments,
  parseDirectTargetBody,
  targetOfRow,
  type DirectShopTargetKind,
  type ResolvedDirectPurchase,
} from "./shop-targets";
import {
  lamportsFor,
  normalizeSolanaSignature,
  readSolanaRecentBlockhash,
  readSolanaQuoteNamer,
  readSolanaTransfer,
  readSolanaTreasuryPayments,
  readSolUsd,
  type SolanaTransferVerification,
  type SolUsdPrice,
} from "./solana-payments";
import { signedInRealmsId } from "./session";
import { purchaseRefusal } from "./shop-admission";
import { recordExternalPurchase } from "./external-purchases";
import { heldIfCovers, type SourceRead } from "./layerswap";
import {
  handleLayerswapQuote,
  handleLayerswapQuoteStatus,
  readWalletSources,
  settleLayerswapPayments,
  sourceWalletOf,
  type LayerswapWorld,
  type SourceWallet,
} from "./layerswap-payments";
import { readPaymentReceipt } from "./l2";

const USDC_UNITS_PER_CENT = 10_000n;

type ExternalRail = Extract<PurchaseRail, "evm" | "solana">;

const EXTERNAL_RAIL_ROWS = `"rail" IN ('evm', 'solana')`;

const quoteSecondsOf = (rail: ExternalRail) => (rail === "solana" ? SOLANA_BLOCKHASH_SECONDS : QUOTE_SECONDS);

export interface ExternalPaymentWorld extends LayerswapWorld {
  db: D1Database;
  access?: ShopAccess | undefined;
  readEntitlements: ReadShopEntitlements;
  evm: (EvmPaymentRail & { rpcUrl: string }) | null;
  solana: (SolanaPaymentRail & { rpcUrl: string }) | null;
  verifyEvm?: (options: {
    rpcUrl: string;
    chainId: number;
    expectedChainId: AllowedEvmPaymentChainId;
    token: string;
    treasury: string;
    quoteId: string;
    quotedUnits: bigint;
    txHash: string;
  }) => Promise<EvmTransferVerification>;
  verifySolana?: (options: {
    rpcUrl: string;
    token: string;
    treasury: string;
    quoteId: string;
    signature: string;
  }) => Promise<SolanaTransferVerification>;
  readSolanaBlockhash?: (rpcUrl: string) => Promise<string>;
  readRecentTreasuryPayments: (rail: ExternalRail, after: number | null) => Promise<TreasuryScan>;
  readQuoteNamer: (rail: ExternalRail, txHash: string) => Promise<QuoteNamer>;
  isEvmClaimable?: (options: {
    rpcUrl: string;
    token: string;
    quoteId: string;
    quotedUnits: bigint;
    txHash: string;
  }) => Promise<boolean>;
  readEthUsd?: () => Promise<bigint>;
  readSolUsd?: () => Promise<SolUsdPrice>;
  readLordsQuote: LordsQuoteReader;
  drawEthTag?: () => bigint;
  creditFragments: (credit: FragmentCredit) => Promise<Response>;
  creditPack?: ((credit: PackCredit) => Promise<Response>) | undefined;
  grantDirectSeal?: ((grant: DirectSealGrant) => Promise<Response>) | undefined;
  mintGiftCode?: ((gift: BoughtGift) => Promise<void>) | undefined;
  now: () => number;
}

interface TreasuryScan {
  payments: readonly string[];
  through: number | null;
}

interface ExternalQuoteRow {
  id: string;
  owner: string | null;
  chainId: string;
  gameId: number;
  fragments: number;
  targetKind: DirectShopTargetKind;
  packId: string | null;
  gift: number;
  cents: number;
  rail: ExternalRail;
  networkChainId: number | null;
  token: string;
  treasury: string;
  units: string;
  expiresAt: number;
  createdAt: number;
  txHash: string | null;
  receipt: string | null;
  refused: number;
  payer: string | null;
  paidUnits: string | null;
  reportedTxHash: string | null;
}

const COLUMNS = `"id", "owner", "chain_id" AS "chainId", "game_id" AS "gameId", "fragments",
  "target_kind" AS "targetKind", "pack_id" AS "packId", "gift", "cents", "rail",
  "network_chain_id" AS "networkChainId", "token", "treasury", "units", "expires_at" AS "expiresAt",
  "created_at" AS "createdAt", "tx_hash" AS "txHash", "receipt", "refused", "payer", "paid_units" AS "paidUnits",
  "reported_tx_hash" AS "reportedTxHash"`;

export const externalPaymentWorldOf = (
  env: Pick<
    IdentityEnv,
    | "DB"
    | "GUARDIAN"
    | "ENVIRONMENT"
    | "EVM_RPC_URL"
    | "SOLANA_RPC_URL"
    | "VALUE_RELAY"
    | "OPERATOR_TOKEN"
    | "BETTER_AUTH_SECRET"
    | "L2_RPC_URL"
    | "LAYERSWAP_API_KEY"
    | "LAYERSWAP_WEBHOOK_SECRET"
  >,
  access?: ShopAccess,
): ExternalPaymentWorld => {
  const evmRpcUrl = evmRpcUrlOf(env);
  const solanaRpcUrl = solanaRpcUrlOf(env);
  const now = () => Math.floor(Date.now() / 1000);
  return {
    db: env.DB,
    access,
    readEntitlements: shopEntitlementsOf(env, now),
    evm: evmRpcUrl ? { ...evmPaymentRail(env.ENVIRONMENT), rpcUrl: evmRpcUrl } : null,
    solana: solanaRpcUrl ? { ...solanaPaymentRail(env.ENVIRONMENT), rpcUrl: solanaRpcUrl } : null,
    layerswap: layerswapRailOf(env),
    readReceipt: (transactionHash) => readPaymentReceipt(env, transactionHash),
    readRecentTreasuryPayments: (rail, after) => readTreasuryPaymentsOf(env, rail, after, now()),
    readQuoteNamer: (rail, txHash) => readQuoteNamerOf(env, rail, txHash),
    readLordsQuote: ekuboQuote,
    creditFragments: creditFragmentsOf(env),
    creditPack: creditPackOf(env),
    grantDirectSeal: grantDirectSealOf(env),
    mintGiftCode: giftCodeMinterOf(env),
    now,
  };
};

const payTokenOf = (config: EvmPaymentRail | SolanaPaymentRail, key: unknown): ExternalPayToken | null =>
  config.tokens.find((token) => token.key === key) ?? null;

const payTokenKeyOf = (world: ExternalPaymentWorld, quote: Pick<ExternalQuoteRow, "rail" | "token">) => {
  const config = world[quote.rail];
  if (!config) throw new Error(`${quote.rail}_rail_disabled`);
  const token = config.tokens.find(({ address }) => address.toLowerCase() === quote.token.toLowerCase());
  if (!token) throw new Error(`${quote.rail}_quote_token_not_offered: ${quote.token}`);
  return token.key;
};

const productOf = (world: ExternalPaymentWorld, quote: Pick<ExternalQuoteRow, "rail" | "token">) =>
  `${quote.rail}_${payTokenKeyOf(world, quote)}` as ExternalProduct;

const unitsReaderOf = (world: ExternalPaymentWorld, key: ExternalPayTokenKey): TokenUnitsReader => {
  const readers: Record<ExternalPayTokenKey, TokenUnitsReader> = {
    usdc: async (cents) => BigInt(cents) * USDC_UNITS_PER_CENT,
    eth: async (cents) => ethWeiFor(cents, await ethUsdOf(world)),
    lords: async (cents) => lordsWeiOf(world, cents),
    sol: async (cents) => lamportsFor(cents, await solUsdOf(world)),
  };
  return readers[key];
};

const lordsWeiOf = async (world: ExternalPaymentWorld, cents: number) => {
  const wei = await quoteLordsWei(cents, world.readLordsQuote);
  if (wei === null) throw new Error("lords_price_unavailable");
  return wei;
};

const ethUsdOf = (world: ExternalPaymentWorld) => {
  if (world.readEthUsd) return world.readEthUsd();
  if (!world.evm) throw new Error("evm_rail_disabled");
  return readEthUsd({ rpcUrl: world.evm.rpcUrl, feed: world.evm.ethUsdFeed, now: world.now() });
};

const solUsdOf = (world: ExternalPaymentWorld) => {
  if (world.readSolUsd) return world.readSolUsd();
  if (!world.solana) throw new Error("solana_rail_disabled");
  return readSolUsd({ rpcUrl: world.solana.rpcUrl, feed: world.solana.solUsdFeed, now: world.now() });
};

const drawEthTag = () => {
  const [value] = crypto.getRandomValues(new BigUint64Array(1));
  return (value! % (ETH_QUOTE_TAG - 1n)) + 1n;
};

const externalReceiptId = (rail: ExternalRail, networkChainId: number | null, txHash: string): string => {
  if (rail === "evm") {
    if (networkChainId === null) throw new Error("evm_quote_missing_chain_id");
    return `evm:${networkChainId}:${txHash}`;
  }
  return `sol:${txHash}`;
};

interface AdmittedPurchase {
  owner: string;
  game: NamedGame;
  purchase: ResolvedDirectPurchase;
  body: QuoteBody;
}

async function admitPurchase(
  request: Request,
  auth: IdentityAuth,
  world: ExternalPaymentWorld,
): Promise<AdmittedPurchase | Response> {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!world.access) return json({ error: "shop_unavailable" }, 503);
  const body = await readQuoteBody(request);
  if (!body) return json({ error: "invalid_quote_request" }, 400);
  const game = namedGame(body.chain, body.game);
  const seat = await authorizeShop(request, auth, world.access, game);
  if (seat instanceof Response) return seat;
  const parsed = parseDirectTargetBody(body.raw);
  if ("error" in parsed) return json({ error: parsed.error }, 400);
  const refusal = await purchaseRefusal(world, seat.owner, game!, parsed);
  if (refusal) return refusal;
  return { owner: seat.owner, game: game!, purchase: parsed, body };
}

export async function handleExternalQuote(
  request: Request,
  auth: IdentityAuth,
  world: ExternalPaymentWorld,
): Promise<Response> {
  const admitted = await admitPurchase(request, auth, world);
  if (admitted instanceof Response) return admitted;
  const { owner, game, purchase: parsed, body } = admitted;
  if (body.rail === "layerswap") return handleLayerswapQuote(world, { owner, game, purchase: parsed }, body.raw);
  const config = body.rail === "evm" ? world.evm : world.solana;
  if (!config) return json({ error: "rail_disabled" }, 503);
  const token = payTokenOf(config, body.token);
  if (!token) return json({ error: "unsupported_token" }, 400);
  if (world.evm && body.rail === "evm" && !isRailEvmChain(body.networkChainId, world.evm)) {
    return json({ error: "unsupported_chain" }, 400);
  }
  const recentBlockhash = body.rail === "solana" ? await solanaBlockhashOf(world, world.solana!) : null;
  if (recentBlockhash instanceof Response) return recentBlockhash;
  const current = await unitsReaderOf(
    world,
    token.key,
  )(parsed.cents).catch((error: unknown) => {
    console.error("[shop] the market could not quote", body.rail, token.key, error);
    return null;
  });
  if (current === null) return json({ error: "price_unavailable" }, 503);
  return json(
    await quoteExternalPurchase(world, {
      owner,
      game,
      purchase: parsed,
      rail: body.rail,
      config,
      token,
      current,
      recentBlockhash,
    }),
  );
}

export type WalletSourceOffer = {
  network: WalletPayNetwork;
  token: WalletPayToken;
  held: string;
  decimals: number;
  gasless: boolean;
} & ({ rail: "layerswap" } | { rail: "evm"; key: ExternalPayTokenKey });

type DirectRead = Extract<WalletSourceOffer, { rail: "evm" }> | null | "unread";

export async function handleWalletSources(
  request: Request,
  auth: IdentityAuth,
  world: ExternalPaymentWorld,
): Promise<Response> {
  const admitted = await admitPurchase(request, auth, world);
  if (admitted instanceof Response) return admitted;
  if (!world.layerswap) return json({ error: "rail_disabled" }, 503);
  const wallet = sourceWalletOf(admitted.body.raw);
  if (wallet instanceof Response) return wallet;
  const cents = admitted.purchase.cents;
  const [bridged, direct] = await Promise.all([
    readWalletSources(world.layerswap, wallet, cents).catch((error: unknown) => {
      console.error("[shop] layerswap networks could not be read", error);
      return ["unread" as const];
    }),
    readDirectEvmSources(world, wallet, cents),
  ]);
  const reads = [...bridged.map(layerswapOfferOf), ...direct];
  const sources = reads.filter((read): read is WalletSourceOffer => read !== null && read !== "unread");
  if (sources.length === 0 && reads.includes("unread")) return json({ error: "wallet_unread" }, 503);
  return json({ sources });
}

const layerswapOfferOf = (read: SourceRead): WalletSourceOffer | null | "unread" =>
  read === null || read === "unread"
    ? read
    : {
        rail: "layerswap",
        network: read.source.network,
        token: read.source.token,
        held: read.held.toString(),
        decimals: read.decimals,
        gasless: read.gasless,
      };

const readDirectEvmSources = (
  world: ExternalPaymentWorld,
  wallet: SourceWallet,
  cents: number,
): Promise<DirectRead[]> => {
  const rail = world.evm;
  if (!rail || wallet.family !== "evm") return Promise.resolve([]);
  const tokens = directRailTokensOf("evm", rail.tokens, true);
  return Promise.all(tokens.map((token) => readDirectEvmSource(world, rail, token, wallet.sourceAddress, cents)));
};

async function readDirectEvmSource(
  world: ExternalPaymentWorld,
  rail: EvmPaymentRail & { rpcUrl: string },
  token: ExternalPayToken,
  address: string,
  cents: number,
): Promise<DirectRead> {
  const coin = {
    family: "evm" as const,
    nodeUrl: rail.rpcUrl,
    contract: token.address === EVM_NATIVE_TOKEN ? null : token.address,
    gasless: false,
  };
  try {
    const units = await unitsReaderOf(world, token.key)(cents);
    const held = await heldIfCovers(coin, address, units, world.layerswap?.fetch ?? fetch);
    if (held === null) return null;
    return {
      rail: "evm",
      key: token.key,
      network: EVM_PAYMENT_NETWORKS[rail.chainId],
      token: EXTERNAL_PAY_TOKENS[token.key].symbol,
      held: held.toString(),
      decimals: token.decimals,
      gasless: false,
    };
  } catch (error) {
    console.warn("[shop] a direct wallet balance could not be read", token.symbol, error);
    return "unread";
  }
}

const isRailEvmChain = (networkChainId: number | undefined, rail: EvmPaymentRail) => {
  if (networkChainId === undefined) return true;
  try {
    assertAllowedEvmPaymentChain(networkChainId, rail.chainId);
    return true;
  } catch {
    return false;
  }
};

const solanaBlockhashOf = async (world: ExternalPaymentWorld, rail: { rpcUrl: string }) => {
  try {
    return await (world.readSolanaBlockhash ?? readSolanaRecentBlockhash)(rail.rpcUrl);
  } catch (error) {
    console.error("[shop] solana blockhash read failed", error);
    return json({ error: "solana_unavailable" }, 503);
  }
};

export async function handleExternalPay(
  request: Request,
  auth: IdentityAuth,
  world: ExternalPaymentWorld,
): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const owner = await signedInRealmsId(request, auth);
  if (typeof owner !== "string") return owner;
  const asked = await readPayBody(request);
  if (!asked) return json({ error: "invalid_payment" }, 400);
  const quote = await quoteById(world.db, asked.quoteId);
  if (!quote || quote.owner !== owner) return json({ error: "unknown_quote" }, 404);
  const normalizedHash = normalizeHashForRail(quote.rail, asked.txHash);
  if (!normalizedHash) return json({ error: "invalid_payment" }, 400);
  if (quote.txHash === normalizedHash) return answerFor(world, await confirmedOrAsRecorded(world, quote));
  if (quote.txHash && !quote.refused) return json({ error: "quote_paid" }, 409);
  const existing = await quoteByHash(world.db, normalizedHash);
  if (existing && !(await tryReclaimExternalHash(world, existing, quote, normalizedHash))) {
    return json({ error: "transaction_used" }, 409);
  }
  const claim = await readClaim(world, quote, normalizedHash);
  if (claim !== "shown") {
    await keepReportedHash(world.db, quote.id, normalizedHash);
    return claim === "absent" && isOverdue(world, quote)
      ? json({ error: "quote_expired" }, 410)
      : json({ state: "delivering" }, 202);
  }
  if (!(await claimExternalQuote(world.db, quote, normalizedHash))) {
    const raced = await quoteById(world.db, quote.id);
    if (raced?.txHash === normalizedHash) return answerFor(world, await confirmedOrAsRecorded(world, raced));
    return json({ error: "quote_paid" }, 409);
  }
  const claimed = await quoteById(world.db, quote.id);
  return answerFor(world, await confirmedOrAsRecorded(world, claimed!));
}

const readClaim = async (
  world: ExternalPaymentWorld,
  quote: ExternalQuoteRow,
  txHash: string,
): Promise<"shown" | "absent" | "unread"> => {
  try {
    return (await isClaimable(world, quote, txHash)) ? "shown" : "absent";
  } catch (error) {
    console.warn("[shop] a payment is claimed once the chain answers", quote.rail, txHash, error);
    return "unread";
  }
};

const isClaimable = async (world: ExternalPaymentWorld, quote: ExternalQuoteRow, txHash: string) => {
  if (quote.rail === "solana") return (await verifyExternalTransfer(world, quote, txHash)).status !== "pending";
  if (!world.evm) throw new Error("evm_rail_disabled");
  return (world.isEvmClaimable ?? isEvmTransactionClaimable)({
    rpcUrl: world.evm.rpcUrl,
    token: quote.token,
    quoteId: quote.id,
    quotedUnits: BigInt(quote.units),
    txHash,
  });
};

export async function handleExternalQuoteStatus(
  request: Request,
  auth: IdentityAuth,
  world: ExternalPaymentWorld,
): Promise<Response> {
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const owner = await signedInRealmsId(request, auth);
  if (typeof owner !== "string") return owner;
  const quoteId = decodeURIComponent(new URL(request.url).pathname.split("/").pop() ?? "");
  const swapAnswer = await handleLayerswapQuoteStatus(world, owner, quoteId);
  if (swapAnswer) return swapAnswer;
  const quote = await quoteById(world.db, quoteId);
  if (!quote || quote.owner !== owner) return json({ error: "unknown_quote" }, 404);
  if (quote.txHash || quote.refused) return answerFor(world, await confirmedOrAsRecorded(world, quote));
  return isOverdue(world, quote) ? json({ error: "quote_expired" }, 410) : json({ state: "awaiting" }, 202);
}

export async function settleExternalPayments(world: ExternalPaymentWorld) {
  for (const rail of ["evm", "solana"] as const)
    if (world[rail])
      await claimUnreported(externalRail(world, rail)).catch((error: unknown) => {
        console.warn("[shop] unreported external payments wait for the next minute", rail, error);
      });
  for (const quote of await unsettledExternalQuotes(world.db)) {
    try {
      const confirmed = await confirmExternalPayment(world, quote);
      if (confirmed.refused || confirmed.confirming || !isOverdue(world, confirmed)) continue;
      const { txHash, receipt } = confirmed;
      if (!txHash || !receipt || (await outcomeOf(world.db, confirmed))) continue;
      await refuseAndKeep(world, confirmed, { txHash, receipt });
    } catch (error) {
      console.warn("[shop] an external payment waits for the next minute", quote.rail, quote.txHash, error);
    }
  }
  await settleLayerswapPayments(world);
  await deliverFragmentCredits(world);
  await deliverDirectShopFulfillments(world);
}

interface ExternalQuoteRequest {
  owner: string;
  game: { chainId: string; gameId: number };
  purchase: ResolvedDirectPurchase;
  rail: ExternalRail;
  config: EvmPaymentRail | SolanaPaymentRail;
  token: ExternalPayToken;
  current: bigint;
  recentBlockhash: string | null;
}

async function quoteExternalPurchase(world: ExternalPaymentWorld, asked: ExternalQuoteRequest) {
  const quote = await recordExternalQuote(world, asked);
  return {
    fragments: asked.purchase.responseFragments,
    cents: asked.purchase.cents,
    ...(asked.purchase.targetKind !== "fragments" ? { target: asked.purchase.target } : {}),
    quote: {
      id: quote.id,
      rail: quote.rail,
      chainId: quote.networkChainId,
      token: quote.token,
      symbol: asked.token.symbol,
      decimals: asked.token.decimals,
      treasury: quote.treasury,
      units: quote.units,
      memo: memoOf(quote),
      recentBlockhash: asked.recentBlockhash,
      expiresAt: quote.expiresAt,
    },
  };
}

const memoOf = (quote: Pick<ExternalQuoteRow, "id" | "rail" | "token">): string | null => {
  if (quote.rail === "solana") return quote.id;
  return isNativeEth(quote.token) ? null : evmQuoteCalldataSuffix(quote.id);
};

async function recordExternalQuote(
  world: ExternalPaymentWorld,
  asked: ExternalQuoteRequest,
): Promise<ExternalQuoteRow> {
  const now = world.now();
  const units =
    asked.token.key === "eth" ? taggedEthQuote(asked.current, (world.drawEthTag ?? drawEthTag)()) : asked.current;
  const quote: ExternalQuoteRow = {
    id: crypto.randomUUID(),
    owner: asked.owner,
    chainId: asked.game.chainId,
    gameId: asked.game.gameId,
    fragments: asked.purchase.fragments,
    targetKind: asked.purchase.targetKind,
    packId: asked.purchase.packId,
    gift: asked.purchase.gift ? 1 : 0,
    cents: asked.purchase.cents,
    rail: asked.rail,
    networkChainId: asked.rail === "evm" ? (asked.config as EvmPaymentRail).chainId : null,
    token: asked.token.address,
    treasury: asked.config.treasury,
    units: units.toString(),
    expiresAt: now + quoteSecondsOf(asked.rail),
    createdAt: now,
    txHash: null,
    receipt: null,
    refused: 0,
    payer: null,
    paidUnits: null,
    reportedTxHash: null,
  };
  await world.db
    .prepare(
      `INSERT INTO "external_payment_quotes" ("id", "owner", "chain_id", "game_id", "fragments", "target_kind", "pack_id",
       "gift", "cents", "rail", "network_chain_id", "token", "treasury", "units", "expires_at", "created_at")
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      quote.id,
      quote.owner,
      quote.chainId,
      quote.gameId,
      quote.fragments,
      quote.targetKind,
      quote.packId,
      quote.gift,
      quote.cents,
      quote.rail,
      quote.networkChainId,
      quote.token,
      quote.treasury,
      quote.units,
      quote.expiresAt,
      quote.createdAt,
    )
    .run();
  return quote;
}

type ConfirmedQuote = ExternalQuoteRow & { confirming?: true; confirmations?: number | undefined };

const confirmationsOf = (verification: EvmTransferVerification | SolanaTransferVerification) =>
  "confirmations" in verification ? verification.confirmations : undefined;

const confirmedOrAsRecorded = (world: ExternalPaymentWorld, quote: ExternalQuoteRow): Promise<ConfirmedQuote> =>
  confirmExternalPayment(world, quote).catch((error: unknown) => {
    console.warn("[shop] an external payment is confirmed on the next minute", quote.rail, quote.txHash, error);
    return quote;
  });

async function confirmExternalPayment(world: ExternalPaymentWorld, quote: ExternalQuoteRow): Promise<ConfirmedQuote> {
  if (!quote.txHash || !quote.receipt || quote.refused || (await outcomeOf(world.db, quote))) return quote;
  const verification = await verifyExternalTransfer(world, quote, quote.txHash);
  if (verification.status === "pending") return quote;
  if (verification.status === "confirming")
    return { ...quote, confirming: true, confirmations: confirmationsOf(verification) };
  if (verification.status === "reverted" || verification.status === "unrelated") {
    await refuse(world.db, quote.id);
    return { ...quote, refused: 1 };
  }
  const { txHash, receipt } = quote;
  if (verification.status === "unmatched") return refuseAndKeep(world, quote, { txHash, receipt });
  if (verification.status === "unquoted") {
    if (!isInPaymentWindow(verification.timestamp, quote)) return refuseAndKeep(world, quote, { txHash, receipt });
    await recordExternalPurchase(
      world.db,
      productOf(world, quote),
      quote,
      verification,
      "unfulfilled_unquoted",
      quote.receipt,
      world.now(),
    );
    return { ...quote, payer: verification.payer, paidUnits: verification.paidUnits.toString() };
  }
  const outcome = await externalPurchaseOutcome(world, quote, verification.paidUnits, verification.timestamp);
  await recordExternalPurchase(
    world.db,
    productOf(world, quote),
    quote,
    verification,
    outcome,
    quote.receipt,
    world.now(),
  );
  if (outcome === "fragments") await deliverFragmentCredits(world, quote.receipt);
  if (outcome === "pack" || outcome === "seal") await deliverDirectShopFulfillments(world, quote.receipt);
  return { ...quote, payer: verification.payer, paidUnits: verification.paidUnits.toString() };
}

async function verifyExternalTransfer(
  world: ExternalPaymentWorld,
  quote: ExternalQuoteRow,
  txHash: string,
): Promise<EvmTransferVerification | SolanaTransferVerification> {
  if (quote.rail === "evm") {
    if (!world.evm) throw new Error("evm_rail_disabled");
    if (quote.networkChainId === null) throw new Error("evm_quote_missing_chain_id");
    assertAllowedEvmPaymentChain(quote.networkChainId, world.evm.chainId);
    const verify = world.verifyEvm ?? readEvmTransfer;
    return verify({
      rpcUrl: world.evm.rpcUrl,
      chainId: quote.networkChainId,
      expectedChainId: world.evm.chainId,
      token: quote.token,
      treasury: quote.treasury,
      quoteId: quote.id,
      quotedUnits: BigInt(quote.units),
      txHash,
    });
  }
  if (!world.solana) throw new Error("solana_rail_disabled");
  const verify = world.verifySolana ?? readSolanaTransfer;
  return verify({
    rpcUrl: world.solana.rpcUrl,
    token: quote.token,
    treasury: quote.treasury,
    quoteId: quote.id,
    signature: txHash,
  });
}

async function externalPurchaseOutcome(
  world: ExternalPaymentWorld,
  quote: ExternalQuoteRow,
  paidUnits: bigint,
  paidAt: number,
): Promise<PaymentOutcome> {
  return settlePurchaseOutcome(world.db, {
    owner: quote.owner,
    createdAt: quote.createdAt,
    expired: !(await isPaidInQuoteTime({
      paidAt,
      createdAt: quote.createdAt,
      expiresAt: quote.expiresAt,
      cents: quote.cents,
      quotedUnits: BigInt(quote.units),
      readUnits: unitsReaderOf(world, payTokenKeyOf(world, quote)),
    })),
    paidEnough: paidUnits >= BigInt(quote.units),
    targetKind: quote.targetKind,
    packId: quote.packId,
    gift: quote.gift === 1,
    chainId: quote.chainId,
    gameId: quote.gameId,
    receipt: quote.receipt ?? undefined,
    readEntitlements: world.readEntitlements,
  });
}

const answerFor = (world: ExternalPaymentWorld, quote: ConfirmedQuote) =>
  paymentStatusResponse(world.db, {
    progress:
      quote.confirmations === undefined
        ? undefined
        : { confirmations: quote.confirmations, needed: EVM_MIN_CONFIRMATIONS },
    receipt: quote.receipt,
    refused: Boolean(quote.refused),
    fragments: quote.fragments,
    target: quote.targetKind !== "fragments" ? targetOfRow(quote) : undefined,
    refund: { token: quote.token, wei: quote.paidUnits },
  });

const outcomeOf = (db: D1Database, quote: ExternalQuoteRow) =>
  quote.receipt
    ? db
        .prepare(`SELECT "outcome" FROM "store_receipts" WHERE "receipt" = ?`)
        .bind(quote.receipt)
        .first<PaymentOutcome>("outcome")
    : Promise.resolve(null);

const quoteById = (db: D1Database, id: string) =>
  db
    .prepare(`SELECT ${COLUMNS} FROM "external_payment_quotes" WHERE ${EXTERNAL_RAIL_ROWS} AND "id" = ?`)
    .bind(id)
    .first<ExternalQuoteRow>();

const quoteByHash = (db: D1Database, txHash: string) =>
  db
    .prepare(`SELECT ${COLUMNS} FROM "external_payment_quotes" WHERE ${EXTERNAL_RAIL_ROWS} AND "tx_hash" = ?`)
    .bind(txHash)
    .first<ExternalQuoteRow>();

const readTreasuryPaymentsOf = async (
  env: Pick<IdentityEnv, "ENVIRONMENT" | "EVM_RPC_URL" | "SOLANA_RPC_URL">,
  rail: ExternalRail,
  after: number | null,
  now: number,
): Promise<TreasuryScan> => {
  const rpcUrl = rail === "evm" ? evmRpcUrlOf(env) : solanaRpcUrlOf(env);
  if (!rpcUrl) return { payments: [], through: after };
  if (rail === "evm")
    return readEvmTreasuryPayments({
      rpcUrl,
      ...evmPaymentRail(env.ENVIRONMENT),
      seconds: UNSEEN_PAYMENT_SECONDS,
      after,
    });
  const payments = await readSolanaTreasuryPayments({
    rpcUrl,
    ...solanaPaymentRail(env.ENVIRONMENT),
    since: now - UNSEEN_PAYMENT_SECONDS,
  });
  return { payments, through: null };
};

type QuoteNamer = (quote: ExternalQuoteRow) => boolean;

const readQuoteNamerOf = async (
  env: Pick<IdentityEnv, "ENVIRONMENT" | "EVM_RPC_URL" | "SOLANA_RPC_URL">,
  rail: ExternalRail,
  txHash: string,
): Promise<QuoteNamer> => {
  const rpcUrl = rail === "evm" ? evmRpcUrlOf(env) : solanaRpcUrlOf(env);
  if (!rpcUrl) return () => false;
  if (rail === "evm") {
    const names = await readEvmQuoteNamer({ rpcUrl, txHash });
    return (quote) => names({ token: quote.token, quoteId: quote.id, quotedUnits: BigInt(quote.units) });
  }
  const names = await readSolanaQuoteNamer({ rpcUrl, signature: txHash });
  return (quote) => names({ token: quote.token, treasury: quote.treasury, quoteId: quote.id });
};

const externalRail = (world: ExternalPaymentWorld, rail: ExternalRail): UnreportedRail<ExternalQuoteRow> => {
  const scanned = { chainId: rail === "evm" ? world.evm?.chainId : undefined, through: null as number | null };
  return {
    name: rail,
    openQuotes: async () =>
      (
        await openQuotesOf<ExternalQuoteRow>(
          world.db,
          { table: "external_payment_quotes", columns: COLUMNS, paidBy: "tx_hash" },
          world.now(),
        )
      ).filter((quote) => quote.rail === rail),
    recentPayments: async (waiting) => {
      const scan = await world.readRecentTreasuryPayments(rail, await scannedThrough(world.db, scanned.chainId));
      scanned.through = scan.through;
      return [...reportedPayments(world, waiting), ...treasuryPayments(world, rail, scan.payments)];
    },
    isHeld: async (txHash) => (await quoteByHash(world.db, txHash)) !== null,
    claim: (quote, txHash) => claimExternalQuote(world.db, quote, txHash),
    markRead: () => markScanned(world.db, scanned.chainId, scanned.through),
  };
};

const reportedPayments = (world: ExternalPaymentWorld, waiting: readonly ExternalQuoteRow[]) =>
  waiting.flatMap(({ id, reportedTxHash }) =>
    reportedTxHash
      ? [
          {
            id: reportedTxHash,
            quoteFor: async (open: readonly ExternalQuoteRow[]) => {
              const quote = open.find((candidate) => candidate.id === id);
              return quote && (await isClaimable(world, quote, reportedTxHash)) ? quote : null;
            },
          },
        ]
      : [],
  );

const treasuryPayments = (world: ExternalPaymentWorld, rail: ExternalRail, payments: readonly string[]) =>
  payments.flatMap((paid) => {
    const txHash = normalizeHashForRail(rail, paid);
    return txHash
      ? [
          {
            id: txHash,
            quoteFor: async (open: readonly ExternalQuoteRow[]) =>
              open.find(await world.readQuoteNamer(rail, txHash)) ?? null,
          },
        ]
      : [];
  });

const scannedThrough = async (db: D1Database, chainId: number | undefined) =>
  chainId === undefined
    ? null
    : await db
        .prepare(`SELECT "through_block" FROM "evm_treasury_scans" WHERE "chain_id" = ?`)
        .bind(chainId)
        .first<number>("through_block");

const markScanned = async (db: D1Database, chainId: number | undefined, through: number | null) => {
  if (chainId === undefined || through === null) return;
  await db
    .prepare(
      `INSERT INTO "evm_treasury_scans" ("chain_id", "through_block") VALUES (?1, ?2)
       ON CONFLICT ("chain_id") DO UPDATE SET "through_block" = MAX("through_block", ?2)`,
    )
    .bind(chainId, through)
    .run();
};

const keepReportedHash = (db: D1Database, id: string, txHash: string) =>
  db
    .prepare(`UPDATE "external_payment_quotes" SET "reported_tx_hash" = ? WHERE "id" = ? AND "tx_hash" IS NULL`)
    .bind(txHash, id)
    .run();

const unsettledExternalQuotes = async (db: D1Database) =>
  (
    await db
      .prepare(
        `SELECT ${COLUMNS} FROM "external_payment_quotes" q WHERE ${EXTERNAL_RAIL_ROWS} AND q."receipt" IS NOT NULL AND q."refused" = 0
         AND NOT EXISTS (SELECT 1 FROM "store_receipts" r WHERE r."receipt" = q."receipt")`,
      )
      .all<ExternalQuoteRow>()
  ).results;

async function tryReclaimExternalHash(
  world: ExternalPaymentWorld,
  existing: ExternalQuoteRow,
  claimant: ExternalQuoteRow,
  txHash: string,
): Promise<boolean> {
  const existingOutcome = await outcomeOf(world.db, existing);
  if (existingOutcome !== null && existingOutcome !== "unfulfilled_unquoted") return false;
  const verification = await verifyExternalTransfer(world, claimant, txHash);
  const provenForClaimant =
    verification.status === "confirmed" ||
    (verification.status === "confirming" && "quoteMatched" in verification && Boolean(verification.quoteMatched));
  if (!provenForClaimant) return false;
  const released = await world.db.batch([
    ...(existingOutcome === "unfulfilled_unquoted" && existing.receipt
      ? [
          world.db
            .prepare(
              `DELETE FROM "store_receipts"
               WHERE "receipt" = ?1 AND "outcome" = 'unfulfilled_unquoted'
               AND EXISTS (SELECT 1 FROM "external_payment_quotes" WHERE "id" = ?2 AND "refund_transaction" IS NULL)`,
            )
            .bind(existing.receipt, existing.id),
        ]
      : []),
    world.db
      .prepare(
        `UPDATE "external_payment_quotes"
         SET "refused" = 1, "tx_hash" = NULL, "receipt" = NULL, "payer" = NULL, "paid_units" = NULL
         WHERE "id" = ? AND "refund_transaction" IS NULL`,
      )
      .bind(existing.id),
  ]);
  return (released.at(-1)?.meta.changes ?? 0) === 1;
}

const claimExternalQuote = async (db: D1Database, quote: ExternalQuoteRow, txHash: string) =>
  (
    await db
      .prepare(
        `UPDATE "external_payment_quotes" SET "tx_hash" = ?, "receipt" = ?, "refused" = 0 WHERE "id" = ?
         AND ("tx_hash" IS NULL OR "refused" = 1)`,
      )
      .bind(txHash, externalReceiptId(quote.rail, quote.networkChainId, txHash), quote.id)
      .run()
  ).meta.changes === 1;

const refusal = (db: D1Database, id: string) =>
  db
    .prepare(`UPDATE "external_payment_quotes" SET "refused" = 1, "tx_hash" = NULL, "receipt" = NULL WHERE "id" = ?`)
    .bind(id);

const refuse = (db: D1Database, id: string) => refusal(db, id).run();

async function refuseAndKeep(
  world: ExternalPaymentWorld,
  quote: ExternalQuoteRow,
  claimed: { txHash: string; receipt: string },
) {
  await world.db.batch([
    keepRefusedPayment(world.db, { rail: quote.rail, ...claimed, owner: quote.owner, now: world.now() }),
    refusal(world.db, quote.id),
  ]);
  return { ...quote, refused: 1 };
}

const isOverdue = (world: ExternalPaymentWorld, quote: ExternalQuoteRow) =>
  world.now() > quote.expiresAt + UNSEEN_PAYMENT_SECONDS;

const normalizeHashForRail = (rail: ExternalRail, txHash: unknown): string | null =>
  rail === "evm" ? normalizeEvmTxHash(txHash) : normalizeSolanaSignature(txHash);

interface QuoteBody {
  chain: unknown;
  game: unknown;
  raw: Record<string, unknown>;
  rail: ExternalRail | "layerswap";
  token: unknown;
  networkChainId?: number | undefined;
}

async function readQuoteBody(request: Request): Promise<QuoteBody | null> {
  try {
    const body = JSON.parse(await readBody(request, PAYMENT_BODY_BYTES)) as Record<string, unknown>;
    if (body.rail !== "evm" && body.rail !== "solana" && body.rail !== "layerswap") return null;
    const networkChainId =
      body.networkChainId === undefined || body.networkChainId === null ? undefined : Number(body.networkChainId);
    if (networkChainId !== undefined && !Number.isSafeInteger(networkChainId)) return null;
    return { chain: body.chain, game: body.game, raw: body, rail: body.rail, token: body.token, networkChainId };
  } catch {
    return null;
  }
}

async function readPayBody(request: Request): Promise<{ quoteId: string; txHash: string } | null> {
  try {
    const body = JSON.parse(await readBody(request, PAYMENT_BODY_BYTES)) as Record<string, unknown>;
    return typeof body.quoteId === "string" && typeof body.txHash === "string"
      ? { quoteId: body.quoteId, txHash: body.txHash }
      : null;
  } catch {
    return null;
  }
}
