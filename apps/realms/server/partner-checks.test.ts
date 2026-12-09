import type { AccountPartners } from "@realms-world/identity";
import { keccak256, type Hex } from "viem";
import { describe, expect, it, vi } from "vitest";

import type { IdentityAuth } from "./auth";
import recordedOnBase from "./fixtures/base-signature-checks.json";
import {
  handleAccountPartners,
  handleOperatorPartnerTags,
  handleOperatorPartnerWallets,
  handlePartnerCheck,
  type PartnerWorld,
} from "./partner-checks";
import { createTestD1 } from "./test-d1";
import { walletSignaturesOnBase } from "./wallet-signatures";
import { migrationStatements } from "./workerd-harness";

const PLAYER = "0xa11ce";
const OTHER = "0xb0b";
const PARTNER_ACCOUNT = "0xc0c";
const LISTED = "0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A";
const SECOND = "0x1563915e194D8CfBA1943570603F7606A3115508";
const UNLISTED = "0x5CbDd86a2FA8Dc4bDdd8a8f69dBa48572EeC07FB";
const SIGNED = {
  playerListed:
    "0x0167d99550ccbb39257861bf0a193be8171eb24a52bab99abcda3381ea1a64f90e470cbedd770e56ab7053fe50ca4f819c412cdc31508b0c33f48f8941fbc4c31c",
  otherListed:
    "0x9ff43077a04f97277a6c0bc277f2b68e3915db26c42907a52cf6c9e753f1d04d79d366529a89875760330a5cfcbd578eee602c61e8833c4678e3d8563e74ae231c",
  playerSecond:
    "0x13b41d4dae610478efe5b8a147169fb35fa0e023a06b24d73b06b8466d195b0726e47b4e21ed9f84073f81ce5ecc04fd05cbfdb1e4e8dd83aeb8a13100299d3f1c",
  playerUnlisted:
    "0x2555e2acbbde8c0c06ad73e37132e01cb1d49089be5467921e61fb78f3fc5d1c08d4e109180527706445e5d0c9c2f05b60a6651a7bf5c5a921c1aca60d8fe0631c",
  playerListedByUnlisted:
    "0xc354912792437a05fad79425956a50a62de59669bd2e2508e5b19fbd47ae6c7233b4bf96cf8d44dd6b5b579f75d0a8df8697de04e42bb6652df25a6f4b5f46fd1b",
};
const PARTNER_FILE = `wallet,joined\n${LISTED},2026-11-02\n\n${SECOND.toUpperCase().replace("0X", "0x")},2026-11-03\n${LISTED.toLowerCase()},2026-11-04\n`;

const signedIn = (realmsId: string) =>
  ({ api: { getSession: async () => ({ user: { realmsId } }) } }) as unknown as IdentityAuth;

const partnerWorld = async (): Promise<PartnerWorld> => {
  const db = createTestD1();
  await db.batch(migrationStatements().map((sql) => db.prepare(sql)));
  for (const realmsId of [PLAYER, OTHER, PARTNER_ACCOUNT]) {
    await db
      .prepare(
        `INSERT INTO "user" ("id", "name", "email", "emailVerified", "createdAt", "updatedAt", "realmsId")
         VALUES (?1, ?1, ?1 || '@realms.test', 1, 1, 1, ?1)`,
      )
      .bind(realmsId)
      .run();
  }
  await db.batch([
    db
      .prepare(
        `INSERT INTO "share_links" ("code", "sharer", "kind", "chain_id", "game_id", "moment", "created_at")
       VALUES ('CLASHRLM', ?, 'aspect', NULL, NULL, 0, 1)`,
      )
      .bind(PARTNER_ACCOUNT),
    db.prepare(`INSERT INTO "share_joins" ("friend", "code", "joined_at") VALUES (?, 'CLASHRLM', 2)`).bind(PLAYER),
  ]);
  return { db, privyAppId: "privy-app", now: () => 1_700, signatures: walletSignaturesOnBase(null) };
};

const loadList = (world: PartnerWorld, file: string, account = PARTNER_ACCOUNT) =>
  handleOperatorPartnerWallets(
    new Request(`https://realms.test/api/operator/partners/clash-of-coins/wallets?account=${account}`, {
      method: "PUT",
      body: file,
    }),
    world.db,
    "clash-of-coins",
  );

const BASE_RPC = "https://base.test/rpc";
const BASE_SIGNED = recordedOnBase.vectors as Record<"deployed" | "undeployed", { wallet: Hex; signature: Hex }>;
const BASE_ANSWERS: Record<string, object> = recordedOnBase.answers;

const baseReplay: typeof fetch = async (_url, init) => {
  const request = JSON.parse(String(init?.body)) as { id: number; method: string; params: [{ data: Hex }] };
  const answer = request.method === "eth_call" ? BASE_ANSWERS[keccak256(request.params[0].data)] : undefined;
  if (answer === undefined) throw new Error(`Base was not recorded answering ${request.method}`);
  return Response.json({ jsonrpc: "2.0", id: request.id, ...answer });
};

const baseReverting: typeof fetch = async (_url, init) =>
  Response.json({
    jsonrpc: "2.0",
    id: (JSON.parse(String(init?.body)) as { id: number }).id,
    error: { code: 3, message: "execution reverted", data: "0x" },
  });

const onBase = async (base: typeof fetch): Promise<PartnerWorld> => ({
  ...(await partnerWorld()),
  signatures: walletSignaturesOnBase(BASE_RPC, base),
});

const SMART_FILE = `${PARTNER_FILE}${BASE_SIGNED.deployed.wallet}\n${BASE_SIGNED.undeployed.wallet}\n`;

const check = (world: PartnerWorld, account: string, wallet: string, signature: string) =>
  handlePartnerCheck(
    new Request("https://realms.test/api/partners/clash-of-coins/check", {
      method: "POST",
      body: JSON.stringify({ wallet, signature }),
    }),
    signedIn(account),
    world,
    "clash-of-coins",
  );

const partnersOf = async (world: PartnerWorld, account: string) =>
  (await (
    await handleAccountPartners(new Request("https://realms.test/api/partners"), signedIn(account), world)
  ).json()) as AccountPartners;

interface PartnerTags {
  partner: string;
  listed: number;
  tagged: number;
  tags: { account: string; name: string; wallet: string; verifiedAt: number }[];
}

const tagsOf = async (world: PartnerWorld) =>
  (await (await handleOperatorPartnerTags(world.db, "clash-of-coins")).json()) as PartnerTags;

describe("the partner's list", () => {
  it("lists each address of the partner's file once, lowercased, and loading the same file again changes nothing", async () => {
    const world = await partnerWorld();

    const first = await loadList(world, PARTNER_FILE);
    const again = await loadList(world, PARTNER_FILE);

    expect(await first.json()).toEqual({
      partner: "clash-of-coins",
      account: PARTNER_ACCOUNT,
      listed: 2,
      added: 2,
      removed: 0,
    });
    expect(await again.json()).toEqual({
      partner: "clash-of-coins",
      account: PARTNER_ACCOUNT,
      listed: 2,
      added: 0,
      removed: 0,
    });
    expect((await tagsOf(world)).listed).toBe(2);
  });

  it("makes a new file the whole list: an address it no longer holds is removed", async () => {
    const world = await partnerWorld();
    await loadList(world, PARTNER_FILE);

    const replaced = await loadList(world, `${LISTED}\n${UNLISTED}\n`);

    expect(await replaced.json()).toMatchObject({ listed: 2, added: 1, removed: 1 });
    expect(await check(world, PLAYER, SECOND, SIGNED.playerSecond).then((answer) => answer.json())).toEqual({
      verdict: "not_listed",
    });
  });

  it("refuses a file with a line that is not a wallet address, naming the line, and keeps the list it had", async () => {
    const world = await partnerWorld();
    await loadList(world, PARTNER_FILE);

    const refused = await loadList(world, `${LISTED}\nnot-a-wallet\n0x1234\n`);

    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "bad_lines", lines: [2, 3] });
    expect((await tagsOf(world)).listed).toBe(2);
  });

  it("refuses a file that names no Realms account of the partner", async () => {
    const world = await partnerWorld();

    const refused = await loadList(world, PARTNER_FILE, "0xdead");

    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({ error: "partner_account_unknown" });
  });
});

describe("a player's check", () => {
  it("offers no partner whose list is not loaded", async () => {
    const world = await partnerWorld();

    expect(await partnersOf(world, PLAYER)).toEqual({ privyAppId: "privy-app", partners: [] });
  });

  it("tells an account that came by the partner's link from one that did not", async () => {
    const world = await partnerWorld();
    await loadList(world, PARTNER_FILE);

    expect(await partnersOf(world, PLAYER)).toEqual({
      privyAppId: "privy-app",
      partners: [{ partner: "clash-of-coins", invited: true, tag: null }],
    });
    expect((await partnersOf(world, OTHER)).partners).toEqual([
      { partner: "clash-of-coins", invited: false, tag: null },
    ]);
  });

  it("tags the account whose listed wallet signed, and the same check again answers the same tag", async () => {
    const world = await partnerWorld();
    await loadList(world, PARTNER_FILE);

    const verified = await check(world, PLAYER, LISTED, SIGNED.playerListed);
    const again = await check(world, PLAYER, LISTED, SIGNED.playerListed);

    const tag = { wallet: LISTED.toLowerCase(), verifiedAt: 1_700 };
    expect(await verified.json()).toEqual({ verdict: "verified", ...tag });
    expect(await again.json()).toEqual({ verdict: "verified", ...tag });
    expect((await partnersOf(world, PLAYER)).partners).toEqual([{ partner: "clash-of-coins", invited: true, tag }]);
    expect(await tagsOf(world)).toEqual({
      partner: "clash-of-coins",
      listed: 2,
      tagged: 1,
      tags: [{ account: PLAYER, name: PLAYER, ...tag }],
    });
  });

  it("lets one wallet tag one account only", async () => {
    const world = await partnerWorld();
    await loadList(world, PARTNER_FILE);
    await check(world, PLAYER, LISTED, SIGNED.playerListed);

    const taken = await check(world, OTHER, LISTED, SIGNED.otherListed);

    expect(await taken.json()).toEqual({ verdict: "wallet_taken" });
    expect((await tagsOf(world)).tags).toEqual([expect.objectContaining({ account: PLAYER })]);
  });

  it("answers a wallet the list does not hold as not listed and tags nothing", async () => {
    const world = await partnerWorld();
    await loadList(world, PARTNER_FILE);

    const missed = await check(world, PLAYER, UNLISTED, SIGNED.playerUnlisted);

    expect(await missed.json()).toEqual({ verdict: "not_listed" });
    expect((await tagsOf(world)).tagged).toBe(0);
  });

  it("answers a listed wallet claimed with another wallet's signature as unproven and tags nothing", async () => {
    const world = await partnerWorld();
    await loadList(world, PARTNER_FILE);

    const forged = await check(world, PLAYER, LISTED, SIGNED.playerListedByUnlisted);

    expect(await forged.json()).toEqual({ verdict: "unproven" });
    expect((await tagsOf(world)).tagged).toBe(0);
  });

  it("answers a signature made for another account's name as unproven", async () => {
    const world = await partnerWorld();
    await loadList(world, PARTNER_FILE);

    const replayed = await check(world, OTHER, LISTED, SIGNED.playerListed);

    expect(await replayed.json()).toEqual({ verdict: "unproven" });
  });

  it("verifies a listed key wallet without asking Base", async () => {
    const base = vi.fn(baseReplay);
    const world = await onBase(base);
    await loadList(world, PARTNER_FILE);

    const verified = await check(world, PLAYER, LISTED, SIGNED.playerListed);

    expect(await verified.json()).toMatchObject({ verdict: "verified", wallet: LISTED.toLowerCase() });
    expect(base).not.toHaveBeenCalled();
  });

  it("verifies a listed smart wallet deployed on Base by its ERC-1271 answer, and tags the account", async () => {
    const world = await onBase(baseReplay);
    const { wallet, signature } = BASE_SIGNED.deployed;
    await loadList(world, SMART_FILE);

    const verified = await check(world, PLAYER, wallet, signature);

    expect(await verified.json()).toEqual({ verdict: "verified", wallet: wallet.toLowerCase(), verifiedAt: 1_700 });
    expect((await tagsOf(world)).tags.map((tag) => tag.wallet)).toEqual([wallet.toLowerCase()]);
  });

  it("verifies a listed smart wallet not yet deployed by its ERC-6492 signature on Base, and tags the account", async () => {
    const world = await onBase(baseReplay);
    const { wallet, signature } = BASE_SIGNED.undeployed;
    await loadList(world, SMART_FILE);

    const verified = await check(world, PLAYER, wallet, signature);

    expect(await verified.json()).toEqual({ verdict: "verified", wallet: wallet.toLowerCase(), verifiedAt: 1_700 });
    expect((await tagsOf(world)).tags.map((tag) => tag.wallet)).toEqual([wallet.toLowerCase()]);
  });

  it("answers a smart wallet's signature made for another account's name as unproven on Base", async () => {
    const world = await onBase(baseReplay);
    await loadList(world, SMART_FILE);

    for (const { wallet, signature } of [BASE_SIGNED.deployed, BASE_SIGNED.undeployed])
      expect(await (await check(world, OTHER, wallet, signature)).json()).toEqual({ verdict: "unproven" });
    expect((await tagsOf(world)).tagged).toBe(0);
  });

  it("answers a smart wallet's signature as unproven while no Base RPC is configured", async () => {
    const world = await partnerWorld();
    await loadList(world, SMART_FILE);

    for (const { wallet, signature } of [BASE_SIGNED.deployed, BASE_SIGNED.undeployed])
      expect(await (await check(world, PLAYER, wallet, signature)).json()).toEqual({ verdict: "unproven" });
    expect((await tagsOf(world)).tagged).toBe(0);
  });

  it("answers a signature whose check reverts on Base as unproven", async () => {
    const world = await onBase(baseReverting);
    await loadList(world, SMART_FILE);

    const reverted = await check(world, PLAYER, BASE_SIGNED.deployed.wallet, BASE_SIGNED.deployed.signature);

    expect(await reverted.json()).toEqual({ verdict: "unproven" });
  });

  it("answers that the check is unavailable when Base cannot be reached, and tags nothing", async () => {
    const world = await onBase(async () => new Response("unavailable", { status: 503 }));
    await loadList(world, SMART_FILE);

    const unavailable = await check(world, PLAYER, BASE_SIGNED.deployed.wallet, BASE_SIGNED.deployed.signature);

    expect(unavailable.status).toBe(503);
    expect(await unavailable.json()).toEqual({ error: "check_unavailable" });
    expect((await tagsOf(world)).tagged).toBe(0);
  });
});
