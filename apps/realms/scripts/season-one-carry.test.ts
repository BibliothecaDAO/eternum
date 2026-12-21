import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SEASON_ONE_CARRY } from "@realms-world/identity";

import { checkPlan, seasonOneCarryPlan, sendPlan, type KeptAccount } from "./season-one-carry";

const REALMS = "0x5245414c4d53";
const shard = (names: string[], chainId = REALMS) => ({
  chainId,
  games: names.map((name, index) => ({ game_id: index + 1, name })),
});
const kept = (
  realms_id: string | null,
  glory_raw: string,
  fragments: number,
  granted: string | null = null,
): KeptAccount => ({
  realms_id,
  glory_raw,
  fragments,
  starknet_bunker: granted === null ? null : { grant: { realms_id: granted } },
});

it("carries an account's Glory ten times over to its last fraction, and its Fragments as they are into the one Season game, the same requests on every run", () => {
  const accounts = [kept("0xAB", "629250000000", 150), kept(null, "18000000000", 40), kept(null, "0", 100, "0xCD")];
  const plan = seasonOneCarryPlan(accounts, shard(["testnet-1797276600", "frontier-1798000000"]));
  const label = SEASON_ONE_CARRY.label;
  expect(plan).toEqual([
    { path: "/api/operator/glory-carry", body: { chainId: REALMS, realmsId: "0xAB", glory: "6292500000000" } },
    {
      path: "/api/operator/credits/fragments",
      body: { chainId: REALMS, gameId: 2, realmsId: "0xAB", id: "season-1-carry:fragments:0xab", amount: 150, label },
    },
    {
      path: "/api/operator/credits/fragments",
      body: { chainId: REALMS, gameId: 2, realmsId: "0xCD", id: "season-1-carry:fragments:0xcd", amount: 100, label },
    },
  ]);
  expect(seasonOneCarryPlan(accounts, shard(["testnet-1797276600", "frontier-1798000000"]))).toEqual(plan);
});

it("refuses a chain that is not permanent, and a chain with no Season game or more than one", () => {
  expect(() => seasonOneCarryPlan([], shard(["frontier-1798000000"], "0x1"))).toThrow("0x1 is not a permanent chain");
  expect(() => seasonOneCarryPlan([], shard(["testnet-1797276600"]))).toThrow(
    "the chain lists 0 Season games, not one",
  );
  expect(() => seasonOneCarryPlan([], shard(["frontier-1798000000", "frontier-1799000000"]))).toThrow(
    "the chain lists 2 Season games, not one",
  );
});

describe("the check of a plan against the archive", () => {
  const ORIGIN = "https://play.realms.party";
  const UNLINKED_GLORY = "18927756590";
  const ACCOUNTS = [
    { ...kept("0xAB", "500", 150), season_one_address: "0x1" },
    { ...kept("0x0cd", "300", 40), season_one_address: "0x2" },
    { ...kept(null, UNLINKED_GLORY, 355), season_one_address: "0x3" },
    { ...kept("0xef", "0", 0), season_one_address: "0x4" },
    ...Array.from({ length: 6 }, (_, index) => ({
      ...kept(null, "0", 100),
      season_one_address: `0x${(index + 16).toString(16)}`,
    })),
    { ...kept(null, "0", 100, "0xBEE"), season_one_address: "0x30" },
  ];
  const REALMS_HELD = [
    { owner: "0x01", glory_raw: "200" },
    { owner: "0x1", glory_raw: "300" },
    { owner: "0x2", glory_raw: "300" },
    { owner: "0x3", glory_raw: UNLINKED_GLORY },
  ];
  const BOARD = "18927757390";
  const lines = (rows: readonly object[]) => rows.map((row) => `${JSON.stringify(row)}\n`).join("");
  let directory: string;

  const writeArchive = (accounts = ACCOUNTS, realms = REALMS_HELD, board = BOARD) => {
    const files = {
      "accounts.jsonl": lines(accounts),
      "realms.jsonl": lines(realms),
      "board.json": JSON.stringify({ glory_raw: board }),
    };
    const sums = Object.entries(files).map(([file, text]) => {
      writeFileSync(join(directory, file), text);
      return `${createHash("sha256").update(text).digest("hex")}  ${file}\n`;
    });
    writeFileSync(join(directory, "SHA256SUMS"), sums.join(""));
  };
  const planOf = (accounts: readonly KeptAccount[], chainId = REALMS) => ({
    origin: ORIGIN,
    requests: seasonOneCarryPlan(accounts, shard(["frontier-1798000000"], chainId)),
  });
  const withGlory = (...amounts: string[]) =>
    ACCOUNTS.map((account, index) => ({ ...account, glory_raw: amounts[index] ?? account.glory_raw }));
  const found = (plan: ReturnType<typeof planOf>) =>
    checkPlan(directory, plan).differences.map(({ kind, at }) => `${kind}: ${at}`);

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "season-one-carry-"));
    writeArchive();
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    rmSync(directory, { recursive: true });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("passes the right plan and counts what it holds", () => {
    expect(checkPlan(directory, planOf(ACCOUNTS))).toEqual({
      summary: {
        glory: { accounts: 2, total: 8000n, skipped: 1, skippedTotal: BigInt(UNLINKED_GLORY) },
        fragments: { accounts: 3, total: 290n, skipped: 7, skippedTotal: 955n },
        games: [1],
        differences: 0,
      },
      differences: [],
    });
  });

  it("finds two swapped amounts, though the total is right", () => {
    expect(found(planOf(withGlory("300", "500")))).toEqual([
      "glory amount differs: accounts.jsonl:1",
      "glory amount differs: accounts.jsonl:2",
    ]);
  });

  it("finds an amount off by one, and Glory sent at the archive's own scale", () => {
    const right = planOf(ACCOUNTS);
    const withFirstGlory = (glory: string) => ({
      ...right,
      requests: right.requests.map((request, index) =>
        index === 0 ? { ...request, body: { ...request.body, glory } } : request,
      ),
    });
    const wrong = ["glory amount differs: accounts.jsonl:1", "glory total differs from the board: board.json"];
    expect(found(withFirstGlory("5000"))).toEqual([]);
    expect(found(withFirstGlory("5001"))).toEqual(wrong);
    expect(found(withFirstGlory("500"))).toEqual(wrong);
  });

  it("finds a missing account, an extra one and one listed twice under another spelling of its id", () => {
    const [first, second] = ACCOUNTS;
    const total = "glory total differs from the board: board.json";
    expect(found(planOf([first!]))).toEqual([
      "glory missing: accounts.jsonl:2",
      "fragments missing: accounts.jsonl:2",
      "fragments missing: accounts.jsonl:11",
      total,
    ]);
    expect(found(planOf([...ACCOUNTS, kept("0x99", "7", 0)]))).toEqual(["glory not due: plan request 6", total]);
    expect(found(planOf(withGlory("500", "300", UNLINKED_GLORY, "7")))).toEqual([
      "glory not due: plan request 5",
      total,
    ]);
    expect(found(planOf([...ACCOUNTS, { ...second!, realms_id: "0xCD", fragments: 0 }]))).toEqual([
      "glory listed twice: accounts.jsonl:2",
      total,
    ]);
  });

  it("finds another chain, another origin and a Seal, which the season keeps", () => {
    const [, second] = ACCOUNTS;
    const right = planOf(ACCOUNTS);
    const onDev = planOf([second!], "0x5245414c4d535f444556");
    expect(
      found({ ...right, requests: [...right.requests.slice(0, 2), ...onDev.requests, ...right.requests.slice(4)] }),
    ).toEqual(["another chain: plan request 3", "another chain: plan request 4"]);
    expect(found({ ...right, origin: "http://localhost:1" })).toEqual(["another origin: plan"]);
    const mistyped = {
      ...right.requests[1]!,
      path: "/api/operator/credits/direct-seal",
    } as unknown as (typeof right.requests)[0];
    expect(found({ ...right, requests: [...right.requests, mistyped] })).toEqual([
      "unknown request path: plan request 6",
    ]);
  });

  it("finds Fragments that are missing, extra, twice, of another amount, under another credit id or in another game", () => {
    const right = planOf(ACCOUNTS);
    const [, firstFragments, , secondFragments] = right.requests;
    const changed = (body: Record<string, string | number>) => ({
      ...right,
      requests: right.requests.map((request) =>
        request === firstFragments ? { ...request, body: { ...request.body, ...body } } : request,
      ),
    });
    const withFragments = (...amounts: number[]) =>
      ACCOUNTS.map((account, index) => ({ ...account, fragments: amounts[index] ?? account.fragments }));
    expect(found(planOf(withFragments(40, 150)))).toEqual([
      "fragments amount differs: accounts.jsonl:1",
      "fragments amount differs: accounts.jsonl:2",
    ]);
    expect(found(planOf(withFragments(150, 0)))).toEqual(["fragments missing: accounts.jsonl:2"]);
    expect(found(planOf(withFragments(150, 40, 355, 7)))).toEqual(["fragments not due: plan request 5"]);
    expect(found({ ...right, requests: [...right.requests, secondFragments!] })).toEqual([
      "fragments listed twice: accounts.jsonl:2",
    ]);
    expect(found(changed({ id: "season-1-carry:fragments:0xother" }))).toEqual([
      "fragments credit id differs: accounts.jsonl:1",
    ]);
    expect(found(changed({ gameId: 2 }))).toEqual(["2 games named, not one: plan"]);
  });

  it("finds an unlinked account with Fragments beyond the known ones", () => {
    writeArchive([...ACCOUNTS, { ...kept(null, "0", 5), season_one_address: "0x99" }]);
    expect(found(planOf(ACCOUNTS))).toEqual([
      `fragments skipped accounts: ${[3, ...Array.from({ length: 6 }, (_, index) => index + 5), 12]
        .map((line) => `accounts.jsonl:${line}`)
        .join(", ")}`,
    ]);
  });

  it("finds an archive that changed, repeats an id, skips a second account or does not add up", () => {
    const right = planOf(ACCOUNTS);
    appendFileSync(join(directory, "realms.jsonl"), "\n");
    expect(found(right)).toEqual(["archive file changed: realms.jsonl"]);

    writeArchive([...ACCOUNTS, { ...kept("0xEF", "0", 0), season_one_address: "0x99" }]);
    expect(found(right)).toEqual(["Realms id twice in the archive: accounts.jsonl:12"]);

    writeArchive([...ACCOUNTS, { ...kept(null, "0", 0), season_one_address: "0x04" }]);
    expect(found(right)).toEqual(["address twice in the archive: accounts.jsonl:12"]);

    writeArchive(
      [...ACCOUNTS, { ...kept(null, "9", 0), season_one_address: "0x99" }],
      [...REALMS_HELD, { owner: "0x99", glory_raw: "9" }],
      "18927757399",
    );
    expect(found(right)).toEqual(["glory skipped accounts: accounts.jsonl:3, accounts.jsonl:12"]);

    writeArchive(ACCOUNTS, REALMS_HELD.slice(1));
    expect(found(right)).toEqual(["account differs from its Realms: accounts.jsonl:1"]);
  });

  it("finds a Bunker grant whose Realms id is another account's, or not the account's own", () => {
    const right = planOf(ACCOUNTS);
    writeArchive([...ACCOUNTS, { ...kept(null, "0", 0, "0xab"), season_one_address: "0x99" }]);
    expect(found(right)).toEqual(["Realms id twice in the archive: accounts.jsonl:12"]);
    writeArchive([...ACCOUNTS, { ...kept("0x77", "0", 0, "0x78"), season_one_address: "0x99" }]);
    expect(found(right)).toEqual(["Bunker grant names another Realms id: accounts.jsonl:12"]);
  });

  it("names the line it cannot read, never what the line holds", () => {
    writeArchive([{ ...ACCOUNTS[0]!, realms_id: "a-player" }]);
    expect(() => checkPlan(directory, planOf(ACCOUNTS))).toThrow(/^accounts\.jsonl:1 cannot be read$/);
  });

  it("sends nothing from a wrong plan, and a retry sends the whole plan again, never the report of what failed", async () => {
    const planFile = join(directory, "plan.json");
    const post = vi.fn(async (_url: string, _init: RequestInit) => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", post);

    writeFileSync(planFile, JSON.stringify(planOf(withGlory("300", "500"))));
    expect(await sendPlan(directory, planFile, "token")).toBe(false);
    expect(post).not.toHaveBeenCalled();
    expect(existsSync(`${planFile}.failed`)).toBe(false);

    const right = planOf(ACCOUNTS);
    writeFileSync(planFile, JSON.stringify(right));
    expect(await sendPlan(directory, planFile, "token")).toBe(false);
    expect(JSON.parse(readFileSync(`${planFile}.failed`, "utf8"))).toEqual({ failed: right.requests });
    post.mockClear();
    await expect(sendPlan(directory, `${planFile}.failed`, "token")).rejects.toThrow("the plan cannot be read");
    expect(post).not.toHaveBeenCalled();

    post.mockImplementation(async () => new Response(null, { status: 200 }));
    expect(await sendPlan(directory, planFile, "token")).toBe(true);
    expect(post.mock.calls.map(([url, init]) => [url, JSON.parse(init.body as string)])).toEqual(
      right.requests.map(({ path, body }) => [`${ORIGIN}${path}`, body]),
    );
    expect(JSON.parse(readFileSync(`${planFile}.failed`, "utf8"))).toEqual({ failed: [] });
  });
});
