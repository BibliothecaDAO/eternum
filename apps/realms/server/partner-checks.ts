import {
  EVM_WALLET_PATTERN,
  partnerCheckMessage,
  type AccountPartner,
  type AccountPartners,
  type Partner,
  type PartnerCheck,
} from "@realms-world/identity";

import type { Hex } from "viem";

import type { IdentityAuth } from "./auth";
import { json, readBody } from "./http";
import { signedInRealmsId } from "./session";
import { createShareStore } from "./share-store";
import type { WalletSignatures } from "./wallet-signatures";

export interface PartnerWorld {
  db: D1Database;
  privyAppId: string | null;
  now: () => number;
  signatures: WalletSignatures;
}

const REALMS_ID = /^0x[0-9a-f]{1,64}$/i;
const SIGNATURE = /^0x(?:[0-9a-fA-F]{2}){65,}$/;
const LIST_BYTES = 2_000_000;
const CHECK_BYTES = 10_000;
const ROWS_PER_INSERT = 49;

type ListRefusal = { error: "empty_list" } | { error: "bad_lines"; lines: number[] };

export async function handleOperatorPartnerWallets(request: Request, db: D1Database, partner: Partner) {
  if (request.method !== "PUT") return json({ error: "method_not_allowed" }, 405);
  const account = new URL(request.url).searchParams.get("account");
  if (!account || !REALMS_ID.test(account) || !(await isAccount(db, account)))
    return json({ error: "partner_account_unknown" }, 400);
  const list = readWalletList(await readBody(request, LIST_BYTES).catch(() => ""));
  if ("error" in list) return json(list, 400);
  const before = await listedWallets(db, partner);
  await db.batch(replaceListStatements(db, partner, account, list.wallets));
  return json({
    partner,
    account,
    listed: list.wallets.length,
    added: list.wallets.filter((wallet) => !before.has(wallet)).length,
    removed: [...before].filter((wallet) => !list.wallets.includes(wallet)).length,
  });
}

export async function handleOperatorPartnerTags(db: D1Database, partner: Partner) {
  const listed = await db
    .prepare(`SELECT COUNT(*) AS "listed" FROM "partner_wallets" WHERE "partner" = ?`)
    .bind(partner)
    .first<{ listed: number }>();
  const { results } = await db
    .prepare(
      `SELECT t."account", u."name", t."wallet", t."verified_at" AS "verifiedAt" FROM "partner_tags" t
       JOIN "user" u ON u."realmsId" = t."account" WHERE t."partner" = ? ORDER BY t."verified_at" DESC, t."account"`,
    )
    .bind(partner)
    .all<{ account: string; name: string; wallet: string; verifiedAt: number }>();
  return json({ partner, listed: listed?.listed ?? 0, tagged: results.length, tags: results });
}

export async function handleAccountPartners(request: Request, auth: IdentityAuth, world: PartnerWorld) {
  const account = await signedInRealmsId(request, auth);
  if (typeof account !== "string") return account;
  const answer: AccountPartners = { privyAppId: world.privyAppId, partners: await accountPartners(world.db, account) };
  return json(answer);
}

export async function handlePartnerCheck(request: Request, auth: IdentityAuth, world: PartnerWorld, partner: Partner) {
  const account = await signedInRealmsId(request, auth);
  if (typeof account !== "string") return account;
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const proof = readProof(await readBody(request, CHECK_BYTES).catch(() => ""));
  if (!proof) return json({ error: "invalid_request" }, 400);
  if (!(await hasList(world.db, partner))) return json({ error: "partner_unknown" }, 404);
  const name = await accountName(world.db, account);
  if (name === null) return json({ error: "unauthorized" }, 401);
  const message = partnerCheckMessage({ partner, name, wallet: proof.wallet });
  const proven = await world.signatures({ ...proof, message }).catch(() => null);
  if (proven === null) return json({ error: "check_unavailable" }, 503);
  const answer: PartnerCheck = proven
    ? await tagAccount(world, account, partner, proof.wallet.toLowerCase())
    : { verdict: "unproven" };
  return json(answer);
}

const readWalletList = (text: string): { wallets: string[] } | ListRefusal => {
  const lines = text.split(/\r?\n/).map((line) => line.split(",")[0]!.trim().replace(/^"|"$/g, ""));
  const bad: number[] = [];
  const wallets = new Set<string>();
  lines.forEach((line, index) => {
    if (line === "" || (index === 0 && !line.startsWith("0x"))) return;
    if (EVM_WALLET_PATTERN.test(line)) wallets.add(line.toLowerCase());
    else bad.push(index + 1);
  });
  if (bad.length > 0) return { error: "bad_lines", lines: bad };
  return wallets.size === 0 ? { error: "empty_list" } : { wallets: [...wallets] };
};

const replaceListStatements = (db: D1Database, partner: Partner, account: string, wallets: readonly string[]) => [
  db
    .prepare(
      `INSERT INTO "partners" ("partner", "account") VALUES (?, ?)
       ON CONFLICT ("partner") DO UPDATE SET "account" = excluded."account"`,
    )
    .bind(partner, account),
  db.prepare(`DELETE FROM "partner_wallets" WHERE "partner" = ?`).bind(partner),
  ...chunks(wallets, ROWS_PER_INSERT).map((chunk) =>
    db
      .prepare(`INSERT INTO "partner_wallets" ("partner", "address") VALUES ${chunk.map(() => "(?, ?)").join(", ")}`)
      .bind(...chunk.flatMap((wallet) => [partner, wallet])),
  ),
];

const chunks = <T>(items: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

const isAccount = async (db: D1Database, realmsId: string) =>
  (await db.prepare(`SELECT 1 AS "found" FROM "user" WHERE "realmsId" = ?`).bind(realmsId).first()) !== null;

const accountName = async (db: D1Database, realmsId: string) =>
  (await db.prepare(`SELECT "name" FROM "user" WHERE "realmsId" = ?`).bind(realmsId).first<{ name: string }>())?.name ??
  null;

const listedWallets = async (db: D1Database, partner: Partner) =>
  new Set(
    (
      await db
        .prepare(`SELECT "address" FROM "partner_wallets" WHERE "partner" = ?`)
        .bind(partner)
        .all<{ address: string }>()
    ).results.map(({ address }) => address),
  );

const hasList = async (db: D1Database, partner: Partner) =>
  (await db.prepare(`SELECT 1 AS "found" FROM "partner_wallets" WHERE "partner" = ? LIMIT 1`).bind(partner).first()) !==
  null;

const isListed = async (db: D1Database, partner: Partner, wallet: string) =>
  (await db
    .prepare(`SELECT 1 AS "found" FROM "partner_wallets" WHERE "partner" = ? AND "address" = ?`)
    .bind(partner, wallet)
    .first()) !== null;

const accountPartners = async (db: D1Database, account: string): Promise<AccountPartner[]> => {
  const { results } = await db
    .prepare(
      `SELECT p."partner", p."account" AS "partnerAccount", t."wallet", t."verified_at" AS "verifiedAt"
       FROM "partners" p LEFT JOIN "partner_tags" t ON t."partner" = p."partner" AND t."account" = ?
       WHERE EXISTS (SELECT 1 FROM "partner_wallets" w WHERE w."partner" = p."partner") ORDER BY p."partner"`,
    )
    .bind(account)
    .all<{ partner: Partner; partnerAccount: string; wallet: string | null; verifiedAt: number | null }>();
  if (results.length === 0) return [];
  const sharer = await invitingAccount(db, account);
  return results.map(({ partner, partnerAccount, wallet, verifiedAt }) => ({
    partner,
    invited: sharer === partnerAccount,
    tag: wallet !== null && verifiedAt !== null ? { wallet, verifiedAt } : null,
  }));
};

const invitingAccount = async (db: D1Database, account: string) => {
  const store = createShareStore(db);
  return ((await store.joinedLink(account)) ?? (await store.openedInvite(account)))?.sharer ?? null;
};

const isWallet = (value: unknown): value is Hex => typeof value === "string" && EVM_WALLET_PATTERN.test(value);

const isSignature = (value: unknown): value is Hex => typeof value === "string" && SIGNATURE.test(value);

const readProof = (body: string): { wallet: Hex; signature: Hex } | null => {
  const raw = (() => {
    try {
      return JSON.parse(body) as unknown;
    } catch {
      return null;
    }
  })();
  if (!raw || typeof raw !== "object") return null;
  const { wallet, signature } = raw as Record<string, unknown>;
  return isWallet(wallet) && isSignature(signature) ? { wallet, signature } : null;
};

const tagAccount = async (
  world: PartnerWorld,
  account: string,
  partner: Partner,
  wallet: string,
): Promise<PartnerCheck> => {
  if (!(await isListed(world.db, partner, wallet))) return { verdict: "not_listed" };
  await world.db
    .prepare(
      `INSERT INTO "partner_tags" ("account", "partner", "wallet", "verified_at") VALUES (?, ?, ?, ?)
       ON CONFLICT DO NOTHING`,
    )
    .bind(account, partner, wallet, world.now())
    .run();
  const holder = await world.db
    .prepare(`SELECT "account" FROM "partner_tags" WHERE "partner" = ? AND "wallet" = ?`)
    .bind(partner, wallet)
    .first<{ account: string }>();
  if (holder && holder.account !== account) return { verdict: "wallet_taken" };
  const tag = await world.db
    .prepare(`SELECT "wallet", "verified_at" AS "verifiedAt" FROM "partner_tags" WHERE "account" = ? AND "partner" = ?`)
    .bind(account, partner)
    .first<{ wallet: string; verifiedAt: number }>();
  return tag ? { verdict: "verified", ...tag } : { verdict: "not_listed" };
};
