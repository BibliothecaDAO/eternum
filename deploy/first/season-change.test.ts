import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as loadProof from "../../apps/frontier-projection/check/load-proof";
import type { CarryPart } from "../../apps/realms/scripts/season-one-carry";
import { changeArguments } from "./season-change/main";
import { boardMarks, clientCarries } from "./season-change/live-client";
import {
  missing,
  needsOf,
  requireBlitzDecision,
  requireDatesAhead,
  requireReleaseRecord,
  requireReplacedKey,
  requireStorageRecord,
  requireWorkerSecrets,
} from "./season-change/ready";
import { runStep, showSteps } from "./season-change/run";
import {
  BOARD_FILE,
  backupUnits,
  chainIdOf,
  changeSteps,
  bucketDeletions,
  nodeFaults,
  planFile,
  type Change,
  type ChangeFacts,
  type ChangeStep,
  type Command,
} from "./season-change/steps";
import provable from "./season-change/provable.json";
import { ADMIN_ACCESS } from "./admin-access";
import { accountIdentity } from "./chain";
import { PublicError } from "./errors";
import type { PrivateStore } from "./private-store";
import { environments, root } from "./settings";

const BACKUP = "/opt/athanor/backups/season-1-final";
const OLD_KEY = "0xabc";
const DEV_GAME = { game_id: 6, name: "testnet-1799308000" };
const OPENED = { game_id: 7, name: "frontier-1799308800" };
const PAID = { success: true, held: [], shard: { value: { deferred: [] } } };

let directory: string;
beforeEach(() => (directory = mkdtempSync(join(tmpdir(), "season-change-"))));
afterEach(() => rmSync(directory, { recursive: true, force: true }));

class Season {
  readonly ran: string[] = [];
  readonly said: string[] = [];
  readonly carried = new Set<CarryPart>();
  relay: Awaited<ReturnType<ChangeFacts["relay"]>> = PAID;
  guardian = false;
  cut = false;
  boardShown = true;
  blitzSeason: number | null = null;
  bucketRules = ["nightly- after 7 days"];
  hourlyRule = "hourly- after 1 days";
  missing: string[] = [];
  facts: Omit<
    ChangeFacts,
    "missing" | "relay" | "guardianServes" | "carried" | "boardShown" | "blitzSeason" | "bucketDeletions"
  > = {
    box: {
      chain: "SEASON_1",
      initialized: true,
      writesClosed: false,
      head: 1_700_000,
      osCopyHead: null,
      copyTaken: false,
      copyChain: null,
      copyRuns: false,
      copyEquals: false,
      removedAfter: [],
      originalKept: false,
      cosignerChains: [chainIdOf("SEASON_1")],
      checkoutChanges: [],
      missing: [],
      backupUnits: "last season's",
      backupTimerActive: true,
      backedUpSinceInstalled: true,
      alertsWebhook: true,
      alertsTimerActive: false,
      alertsChecked: false,
      operatorTokenHash: "same",
      freeGigabytes: 100,
      availableMemoryGigabytes: 10,
    },
    operatorTokenHash: "same",
    nodeFaults: [],
    boardSaved: true,
    listed: { chainId: chainIdOf("SEASON_1"), games: [{ game_id: 1, name: "frontier-1796212800" }] },
    guardianKey: OLD_KEY,
    calendarSeason: null,
    proofPassed: false,
    osCopyRan: false,
    started: null,
    copyRemoved: false,
    sitePublished: false,
    playersNamed: false,
  };
  readonly change: Change = {
    environment: "production",
    target: environments.production,
    directory,
    settings: {
      backup: BACKUP,
      replacedGuardianKey: OLD_KEY,
      archives: { seasonOne: "/kept/one", seasonZero: "/kept/zero", devconHolders: "/kept/devcon.json" },
      blitz: true,
    },
    revision: "a".repeat(40),
    today: "2026-12-31",
  };
  readonly steps = changeSteps(this.change);

  private readonly effects: [RegExp, () => void][] = [
    [/final-copy close/, () => (this.facts.box.writesClosed = true)],
    [/final-copy take/, () => (this.facts.box.copyTaken = true)],
    [/final-copy start/, () => (this.facts.box.copyRuns = true)],
    [/final-copy compare/, () => (this.facts.box.copyEquals = true)],
    [/final-copy remove/, () => (this.facts.box.copyRuns = false)],
    [
      /run teardown/,
      () =>
        Object.assign(this.facts.box, {
          removedAfter: ["SEASON_1"],
          originalKept: true,
          chain: null,
          initialized: false,
        }),
    ],
    [
      /unlist/,
      () => {
        this.facts.listed = null;
        this.relay = { ...PAID, shard: null };
      },
    ],
    [/final-copy delete-kept/, () => (this.facts.box.originalKept = false)],
    [/device-guardian/, () => (this.facts.guardianKey = "0xdef")],
    [/deploy:cloudflare/, () => this.publish()],
    [/run deploy production/, () => Object.assign(this.facts.box, { chain: "REALMS", initialized: true, head: 40 })],
    [/backup\.py keep/, () => (this.facts.box.osCopyHead = this.facts.box.head)],
    [/-- chain REALMS/, () => (this.facts.box.cosignerChains = [chainIdOf("REALMS")])],
    [/carry\.ts plan .* eternal /, () => this.plan("eternal")],
    [/carry\.ts plan .* fragments /, () => this.plan("fragments")],
    [/carry\.ts send .*eternal\.json/, () => this.carried.add("eternal")],
    [/carry\.ts send .*fragments\.json/, () => this.carried.add("fragments")],
    [/run season production/, () => (this.facts.calendarSeason = 2)],
    [/blitz-season\.ts production 7$/, () => (this.blitzSeason = 7)],
    [
      /lifecycle add eternum-backups hourly-expire hourly- --expire-days 1 /,
      () => this.bucketRules.push(this.hourlyRule),
    ],
    [/bash -s, restarts shard-backup\.timer$/, () => (this.facts.box.backupUnits = backupUnits())],
    [
      /bash -s, restarts payout-alerts\.timer$/,
      () => Object.assign(this.facts.box, { alertsTimerActive: true, alertsChecked: true }),
    ],
  ];

  private publish() {
    this.guardian = true;
    if (this.facts.box.chain === "REALMS") this.facts.listed = { chainId: chainIdOf("REALMS"), games: [] };
  }

  private plan(part: CarryPart) {
    writeFileSync(planFile(directory, part), JSON.stringify({ part }));
  }

  readonly runner = {
    execute: async ({ argv, input }: Command) => {
      const timer = /systemctl restart (\S+\.timer)/.exec(input ?? "")?.[1];
      const line = `${argv.join(" ")}${timer ? `, restarts ${timer}` : ""}`;
      this.ran.push(line);
      this.effects.find(([pattern]) => pattern.test(line))?.[1]();
      if (this.cut) throw new PublicError("cut short");
    },
    read: async (): Promise<ChangeFacts> => ({
      ...structuredClone(this.facts),
      missing: async () => this.missing,
      relay: async () => this.relay,
      guardianServes: async () => this.guardian,
      boardShown: async () => this.boardShown,
      blitzSeason: async () => this.blitzSeason,
      bucketDeletions: async () => this.bucketRules,
      carried: async (part) => this.carried.has(part),
    }),
    start: (step: string) => void (this.facts.started = step),
    finish: () => void (this.facts.started = null),
    record: (what: NonNullable<ChangeStep["record"]>) => {
      if (what === "proof") this.facts.proofPassed = true;
      else if (what === "os-copy") this.facts.osCopyRan = true;
      else if (what === "site") this.facts.sitePublished = true;
      else if (what === "players") this.facts.playersNamed = true;
      else this.facts.copyRemoved = true;
    },
    output: (line: string) => void this.said.push(line),
  };

  run = (step: string, go?: string) => runStep(this.steps, { step, ...(go ? { go } : {}) }, this.runner);
  asked = () => / --go (\S+)$/.exec(this.said.at(-1)!)![1]!;

  async runApproved(step: string) {
    expect(await this.run(step)).toBe(false);
    expect(await this.run(step, this.asked())).toBe(true);
  }

  async runUntil(last: string) {
    for (const { id, approve } of this.steps) {
      if (id === last) return;
      if (id === "opening") this.facts.listed!.games.push(DEV_GAME, OPENED);
      if (["ready", "board", "paid", "results", "opening"].includes(id)) continue;
      if (approve) await this.runApproved(id);
      else await this.run(id);
    }
  }
}

test("a step cut short is the next one again, even when what it changes already shows", async () => {
  const season = new Season();
  const cutShort: string[] = [];
  for (const { id, commands, approve } of season.steps) {
    if (id === "opening") season.facts.listed!.games.push(DEV_GAME, OPENED);
    if (Array.isArray(commands) && !commands.length) continue;
    if (approve) expect(await season.run(id)).toBe(false);
    const go = approve ? season.asked() : undefined;
    season.cut = true;
    await expect(season.run(id, go)).rejects.toThrow("cut short");
    season.cut = false;
    await expect(season.run("another")).rejects.toThrow(`The next step is ${id}, not another`);
    if (approve) await season.runApproved(id);
    else expect(await season.run(id)).toBe(true);
    cutShort.push(id);
  }
  expect(cutShort).toContain("list");
  await expect(season.run("another")).rejects.toThrow("Every step is done");
});

test("a step with no way back asks for the owner's go", () => {
  const { steps } = new Season();
  const askingFor = (asks: (step: ChangeStep) => boolean) => steps.filter(asks).map(({ id }) => id);
  expect(askingFor(({ wayBack, approve }) => wayBack.startsWith("none") && !approve)).toEqual([]);
  expect(askingFor(({ approve }) => Boolean(approve))).toEqual([
    "remove",
    "list",
    "carry-eternal",
    "blitz",
    "carry-fragments",
    "remove-copy",
  ]);
});

test("the site opens on the new chain on the go of that day alone", async () => {
  const season = new Season();
  await season.runUntil("list");
  const ran = [...season.ran];
  expect(await season.run("list")).toBe(false);
  expect(season.said.at(-1)).toContain("--step list --go REALMS-2026-12-31");
  await expect(season.run("list", "REALMS-2026-12-30")).rejects.toThrow("is not the approval");
  expect(season.ran).toEqual(ran);
  await season.runApproved("list");
  expect(season.facts.listed?.chainId).toBe(chainIdOf("REALMS"));
});

test("a removal cut while the shard's files move is finished, not taken for an open chain", async () => {
  const season = new Season();
  await season.runUntil("remove");
  Object.assign(season.facts.box, { writesClosed: false, head: null });
  await expect(season.run("remove")).rejects.toThrow("The next step is close, not remove");
  season.facts.started = "remove";
  await season.runApproved("remove");
  expect(season.facts.started).toBeNull();
});

test("the whole change runs in its order, one step a command, and ends with nothing left to do", async () => {
  const season = new Season();
  await season.runUntil("end");
  await expect(season.run("remove-copy")).rejects.toThrow("Every step is done");
  const order = [
    "final-copy close",
    "final-copy take",
    "final-copy start",
    "final-copy compare",
    "unlist.ts",
    "run teardown",
    "device-guardian",
    "deploy:cloudflare",
    "season-one-board.ts players /kept/one",
    "run deploy production",
    "deploy:cloudflare",
    "genesis-proof.sh",
    "-- prepare",
    "-- chain REALMS",
    "backup.py keep realms-production /opt/athanor/runs/production/data /opt/athanor/backups/os-check-REALMS",
    "lifecycle add eternum-backups",
    "restarts shard-backup.timer",
    "restarts payout-alerts.timer",
    "eternal https",
    "send /kept/one",
    "run season production",
    "blitz-season.ts production 7",
    "fragments https",
    "send /kept/one",
    "final-copy remove",
    "final-copy delete-kept",
  ];
  let from = 0;
  for (const expected of order) {
    const at = season.ran.findIndex((line, index) => index >= from && line.includes(expected));
    expect([expected, at >= from]).toEqual([expected, true]);
    from = at + 1;
  }
});

test("whatever a later step needs is asked for at once, before anything is closed", async () => {
  const season = new Season();
  season.missing = ["service keys: not recorded"];
  season.facts.box.missing = ["/opt/athanor/operator-token"];
  season.facts.box.operatorTokenHash = null;
  await expect(season.run("close")).rejects.toThrow("The next step is ready, not close");
  await expect(season.run("ready")).rejects.toThrow(
    "service keys: not recorded; the box lacks /opt/athanor/operator-token; the box's operator token is not the one in secrets.json",
  );
  expect(season.ran).toEqual([]);
});

test("production is not ready while the box has no channel for the alarm, and dev never asks for one", async () => {
  const season = new Season();
  season.facts.box.alertsWebhook = false;
  await expect(season.run("ready")).rejects.toThrow("the box lacks the owner's Discord channel for step alarm");
  const [ready] = changeSteps({ ...season.change, environment: "dev", target: environments.dev });
  expect(await ready!.look(await season.runner.read())).toEqual({ done: true, detail: "nothing is missing" });
  expect(season.ran).toEqual([]);
});

test("the co-signer waits, before any command, while the box's checkout has a changed file", async () => {
  const season = new Season();
  await season.runUntil("co-signer");
  const ran = [...season.ran];
  season.facts.box.checkoutChanges = ["deploy/shard/backup.py"];
  await expect(season.run("co-signer")).rejects.toThrow(
    "co-signer waits: the box's /opt/eternum has changed files, so it cannot move to this commit: deploy/shard/backup.py;",
  );
  expect(season.ran).toEqual(ran);
  season.facts.box.checkoutChanges = [];
  expect(await season.run("co-signer")).toBe(true);
});

test("the first blocks are copied while the node can undo them, and a late copy is said aloud without stopping the change", async () => {
  const early = new Season();
  await early.runUntil("os-copy");
  await expect(early.run("expiry")).rejects.toThrow("The next step is os-copy, not expiry");
  early.facts.box.head = 9_000;
  expect(await early.run("os-copy")).toBe(true);
  expect(early.said.at(-1)).toBe("os-copy: done; blocks 0 to 9000");
  early.facts.box.osCopyHead = null;
  expect(await early.run("expiry")).toBe(true);

  const late = new Season();
  await late.runUntil("os-copy");
  late.facts.box.head = 9_001;
  await expect(late.run("expiry")).rejects.toThrow("The next step is os-copy, not expiry");
  expect(await late.run("os-copy")).toBe(true);
  expect(late.ran.at(-1)).toStartWith("echo TOO LATE for the first blocks");
  expect(late.ran.some((line) => line.includes("backup.py keep"))).toBe(false);
  expect(await late.run("expiry")).toBe(true);
});

test("on dev the first blocks are copied after the opening, with the first plays in them", () => {
  const change: Change = { ...new Season().change, environment: "dev", target: environments.dev };
  const ids = changeSteps(change).map(({ id }) => id);
  expect(ids.slice(ids.indexOf("opening"), ids.indexOf("blitz"))).toEqual(["opening", "os-copy"]);
});

test("nothing starts until season-change.json says whether Blitz opens, for its swords and shields are sold with it", () => {
  expect(() => requireBlitzDecision({})).toThrow("does not say whether Blitz opens this season");
  expect(() => requireBlitzDecision({ blitz: false })).not.toThrow();
  expect(() => requireBlitzDecision({ blitz: true })).not.toThrow();
});

test("Blitz's season is named after the opening, or left closed when it is planned closed", async () => {
  const open = new Season();
  await open.runUntil("blitz");
  await expect(open.run("carry-fragments")).rejects.toThrow("The next step is blitz, not carry-fragments");
  open.blitzSeason = 6;
  await open.runApproved("blitz");
  expect(open.blitzSeason).toBe(7);

  const closed = new Season();
  closed.change.settings.blitz = false;
  await closed.runUntil("blitz");
  expect(await closed.run("carry-fragments")).toBe(false);
  expect(closed.blitzSeason).toBe(null);

  const undecided = new Season();
  delete undecided.change.settings.blitz;
  await undecided.runUntil("blitz");
  await expect(undecided.run("blitz")).rejects.toThrow("does not say whether Blitz opens this season");
});

test("what the bucket deletes is read from every rule that is on, whatever its name", () => {
  const rule = (name: string, enabled: string, prefix: string, action: string) =>
    `name:     ${name}\nenabled:  ${enabled}\nprefix:   ${prefix}\naction:   ${action}`;
  const listed = (...rules: string[]) =>
    ["Listing lifecycle rules for bucket 'eternum-backups'...", rules.join("\n\n")].join("\n");
  expect(
    bucketDeletions(
      listed(
        rule("nightly-expire", "Yes", "nightly-", "Expire objects after 7 days"),
        rule("hourly-expire", "Yes", "hourly-", "Expire objects after 10 days"),
        rule(
          "another",
          "Yes",
          "(all prefixes)",
          "Expire objects after 1 days, Abort incomplete multipart uploads after 2 days",
        ),
        rule("dated", "Yes", "s1-", "Expire objects on 2027-01-01"),
        rule("off", "No", "season-", "Expire objects after 1 days"),
        rule(
          "Default Multipart Abort Rule",
          "Yes",
          "(all prefixes)",
          "Abort incomplete multipart uploads after 7 days",
        ),
      ),
    ),
  ).toEqual(["nightly- after 7 days", "hourly- after 10 days", "(all prefixes) after 1 days", "s1- on 2027-01-01"]);
  expect(bucketDeletions(listed())).toEqual([]);
});

for (const wrong of [
  "h after 1 days",
  "(all prefixes) after 1 days",
  "hourly- after 10 days",
  "season- after 1 days",
]) {
  test(`the change stops when the rule read back deletes ${wrong}`, async () => {
    const season = new Season();
    await season.runUntil("expiry");
    season.hourlyRule = wrong;
    await expect(season.run("expiry")).rejects.toThrow("expiry ran but its check does not pass");
    expect(season.said.at(-1)).toContain(`STOP: eternum-backups has a rule that deletes ${wrong}`);
    season.bucketRules.push("hourly- after 1 days");
    const ran = season.ran.length;
    await expect(season.run("backups")).rejects.toThrow();
    await expect(season.run("expiry")).rejects.toThrow();
    expect(season.ran).toHaveLength(ran);
    season.bucketRules = ["nightly- after 7 days"];
    season.hourlyRule = "hourly- after 1 days";
    expect(await season.run("expiry")).toBe(true);
  });
}

test("the hourly backup is set up on production alone, its bucket rule before its timer", async () => {
  const season = new Season();
  await season.runUntil("expiry");
  await expect(season.run("backups")).rejects.toThrow("The next step is expiry, not backups");
  await season.run("expiry");
  season.facts.box.backupTimerActive = false;
  await expect(season.run("backups")).rejects.toThrow("backups ran but its check does not pass");
  season.facts.box.backupTimerActive = true;
  season.facts.box.backedUpSinceInstalled = false;
  await expect(season.run("carry-eternal")).rejects.toThrow("The next step is backups, not carry-eternal");
  const dev = changeSteps({ ...season.change, environment: "dev", target: environments.dev }).map(({ id }) => id);
  expect(dev.filter((id) => ["expiry", "backups", "alarm"].includes(id))).toEqual([]);
});

test("the alarm is done only while its timer runs and its last good check is fresh", async () => {
  const season = new Season();
  await season.runUntil("alarm");
  await expect(season.run("carry-eternal")).rejects.toThrow("The next step is alarm, not carry-eternal");
  expect(await season.run("alarm")).toBe(true);
  for (const broken of [{ alertsTimerActive: false }, { alertsChecked: false }]) {
    const working = { ...season.facts.box };
    Object.assign(season.facts.box, broken);
    await expect(season.run("carry-eternal")).rejects.toThrow("The next step is alarm, not carry-eternal");
    season.facts.box = working;
  }
  await season.runApproved("carry-eternal");
});

test("something lost after Season 1's shard stopped does not block the steps that bring a chain back", async () => {
  const season = new Season();
  await season.runUntil("guardian");
  season.missing = ["season dates and inputs: ended"];
  expect(await season.run("guardian")).toBe(true);
});

test("each need that fails is named with its reason, and a private value is never quoted", async () => {
  expect(
    await missing([
      ["kept", () => "a value"],
      ["service keys", () => Promise.reject(new PublicError("not recorded"))],
      ["inputs", () => JSON.parse("0xsecret")],
    ]),
  ).toEqual(["service keys: not recorded", "inputs: missing or unreadable"]);
});

test("dev and production are ready only once this commit passed Herald's load test", async () => {
  const passed = spyOn(loadProof, "loadPassed");
  try {
    const lacking = (environment: "dev" | "production") => {
      const change = { ...new Season().change, environment, target: environments[environment] };
      return missing(needsOf(change, {} as PrivateStore).filter(([what]) => what === "Herald's load test"));
    };
    const commit = Bun.spawnSync(["git", "rev-parse", "HEAD"], { cwd: root }).stdout.toString().trim();
    for (const environment of ["dev", "production"] as const) {
      passed.mockReturnValue(false);
      expect(await lacking(environment)).toEqual([
        expect.stringContaining(`run build.sh herald-rs-load ${commit} first`),
      ]);
      passed.mockReturnValue(true);
      expect(await lacking(environment)).toEqual([]);
    }
  } finally {
    passed.mockRestore();
  }
});

test("production is ready only while this commit's carry passes its own check of Season 1's Glory", async () => {
  const lacking = (environment: "dev" | "production", script: string) => {
    writeFileSync(join(directory, "bun"), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
    const path = process.env.PATH;
    process.env.PATH = `${directory}:${path}`;
    const change = { ...new Season().change, environment, target: environments[environment] };
    const needs = needsOf(change, {} as PrivateStore).filter(([what]) => what.startsWith("Season 1's Glory"));
    return missing(needs).finally(() => (process.env.PATH = path));
  };
  const right = '[ "$3" = check-glory ] && [ "$4 $5 $6" = "/kept/one /kept/zero /kept/devcon.json" ]';
  expect(await lacking("production", right)).toEqual([]);
  const totals = "wrong glory total: the archive holds 5, the plan carries 50, expected 5";
  expect(await lacking("production", `echo '{"differences":1}'; echo '${totals}'; exit 1`)).toEqual([
    expect.stringContaining(`carries it: ${totals}. Every difference: `),
  ]);
  expect(await lacking("production", "exit 1")).toEqual([expect.stringContaining("the archives cannot be read")]);
  expect(await lacking("dev", "exit 1")).toEqual([]);
});

test("a season already begun is never announced as the next one, even while its last day is ahead", () => {
  const dates = { frontierStart: "2026-12-02T12:00:00Z", frontierEnd: "2027-01-04T20:00:00Z" };
  expect(() => requireDatesAhead(dates, Date.parse("2026-12-31T12:00:00Z"))).toThrow("holds a season that has begun");
  expect(() => requireDatesAhead(dates, Date.parse("2026-12-01T12:00:00Z"))).not.toThrow();
});

test("the key to replace is the one that approves devices today, whether or not it still approves wallets too", () => {
  const holds = (secrets: object) => ({ read: <T>() => secrets as T });
  const [wallets, devices] = ["0x11", "0x12"];
  const publicKeyOf = (key: string) => accountIdentity(key).publicKey;
  expect(() => requireReplacedKey(holds({ guardian: wallets }), publicKeyOf(wallets))).not.toThrow();
  const split = holds({ guardian: wallets, deviceGuardian: devices });
  expect(() => requireReplacedKey(split, publicKeyOf(devices))).not.toThrow();
  expect(() => requireReplacedKey(split, publicKeyOf(wallets))).toThrow("is not the key in use");
});

test("a Worker that lacks a secret of this commit is named, and what the publish sends itself is not asked for", async () => {
  const records: Record<string, object> = {
    "secrets.json": { operator: "o", auth: "a", vapidPublic: "p", vapidPrivate: "v", guardian: "0x11" },
    "keys.json": { deployer: "0x1", relay: "0x2", monitor: "0x3", launcher: "0x4", shardRelay: "0x5" },
    [ADMIN_ACCESS]: { teamDomain: "t", audience: "x", writers: [] },
  };
  const store = { read: (name: string) => records[name], readText: () => undefined, writable: false };
  const asked: Record<string, string[]> = {};
  const platform = (lacking?: string) =>
    ({
      store,
      inputs: { rpc: "https://l2.example", evmRpcUrl: "https://eth-mainnet.g.alchemy.com/v2/k", resend: "r" },
      secretsPresent: async ({ id }: { id: string }, secrets: Record<string, string>) => {
        asked[id] = Object.keys(secrets);
        return id !== lacking;
      },
    }) as unknown as Parameters<typeof requireWorkerSecrets>[0];
  await requireWorkerSecrets(platform());
  expect(asked.guardian).toEqual(["GUARDIAN_PRIVATE_KEY"]);
  expect(asked.identity).not.toContain("EVM_RPC_URL");
  await expect(requireWorkerSecrets(platform("relay"))).rejects.toThrow("relay lack one this commit gives them");
});

test("a chain is ready only with the records its own deploy asks for", async () => {
  await requireStorageRecord("REALMS_DEV_2");
  await requireReleaseRecord("REALMS_DEV_2");
  await expect(requireReleaseRecord("UNRECORDED")).rejects.toThrow("UNRECORDED.json records None");
});

function runProof(environment: "dev" | "production", { listed, provable }: { listed: string; provable: boolean }) {
  const { chainName } = environments[environment];
  const asked = join(directory, "asked");
  const box = `#!/bin/sh
echo "$@" >> ${asked}
sent=$(cat)
case "$4$sent" in
  python3*) echo "blocks read"; exit ${provable ? 0 : 1} ;;
  *curl*) echo "$sent" >> ${asked}; echo '{"shard":{"chainId":"${listed}"}}' ;;
  *"docker volume ls"*) echo "volume and container" ;;
  *"is in place"*) echo "init-configuration.json is in place" ;;
esac
`;
  writeFileSync(join(directory, "ssh"), box, { mode: 0o755 });
  writeFileSync(join(directory, "pnpm"), `#!/bin/sh\necho "${chainName} is open to players"\nexit 1\n`, {
    mode: 0o755,
  });
  const { exitCode, stdout } = Bun.spawnSync(
    ["bash", join(root, "deploy/first/season-change/genesis-proof.sh"), environment],
    { env: { ...process.env, PATH: `${directory}:${process.env.PATH}` } },
  );
  return { exitCode, said: stdout.toString().trim().split("\n"), asked: readFileSync(asked, "utf8") };
}

test.each(["dev", "production"] as const)(
  "on %s the proof runs to its end on the listed chain alone",
  (environment) => {
    const { chainName, origin, box, runDirectory } = environments[environment];
    const listed = chainIdOf(chainName);
    const passed = runProof(environment, { listed, provable: true });
    expect(passed.said).toContain("PASSED: deploy refused, and every volume and container is the same");
    expect(passed.exitCode).toBe(0);
    expect(passed.asked).toContain(`curl -fsS ${origin}/api/directory\n`);
    expect(passed.asked).toContain(`-o BatchMode=yes ${box} python3 - ${runDirectory} ${listed} `);
    expect(passed.said[0]).toBe("init-configuration.json is in place");
    expect(passed.said.at(-1)).toBe("init-configuration.json is in place");

    const unprovable = runProof(environment, { listed, provable: false });
    expect(unprovable.said.at(-1)).toBe(`STOP: ${chainName} could not take proofs later. Nothing was touched.`);
    expect(unprovable.exitCode).toBe(1);

    const other = runProof(environment, { listed: "0x1", provable: true });
    expect(other.said).toEqual([
      `STOP: seen from the box, the directory lists 0x1, not ${chainName}. Nothing was touched.`,
    ]);
    expect(other.exitCode).toBe(1);
  },
);

test("the proof hides a file without which the deploy takes the chain for an unfinished one", () => {
  const proof = readFileSync(join(root, "deploy/first/season-change/genesis-proof.sh"), "utf8");
  const deploy = readFileSync(join(root, "deploy/athanor/scripts/deploy.py"), "utf8");
  const required = /required = \(([^)]*)\)/.exec(deploy)![1]!;
  const hidden = /mv \$RUN\/data\/(\S+) \$RUN\/data\/\S+\.hidden"/.exec(proof)![1]!;
  expect(required).toContain(`"${hidden}"`);
});

test("nothing starts while this commit's node could fail to reopen, or its chain could never be proven", async () => {
  expect(nodeFaults()).toEqual([]);
  const compose = readFileSync(join(root, "deploy/shard/compose.yml"), "utf8");
  const config = readFileSync(join(root, "deploy/athanor/chain-config.yaml"), "utf8");
  for (const flag of provable.flags)
    expect(nodeFaults(compose.replace(`- ${flag}\n`, "- --other\n"), config)).toEqual([
      `deploy/shard/compose.yml starts the node without ${flag}`,
    ]);
  for (const [key, value] of Object.entries(provable.config))
    expect(nodeFaults(compose, config.replace(`${key}: "${value}"`, `${key}: "0x1"`))).toEqual([
      `deploy/athanor/chain-config.yaml gives ${key} another value than ${value}`,
    ]);
  const season = new Season();
  season.facts.nodeFaults = ["starts the node without --no-charge-fee"];
  await expect(season.run("close")).rejects.toThrow("The next step is ready, not close");
  await expect(season.run("ready")).rejects.toThrow("starts the node without --no-charge-fee");
  expect(season.ran).toEqual([]);
});

test("a step is refused before its turn, and nothing runs", async () => {
  const season = new Season();
  await expect(season.run("remove", "season-1-final")).rejects.toThrow("The next step is close, not remove");
  expect(season.ran).toEqual([]);
});

test("Season 1's shard stays until the copy beside it holds every row, and then until the owner's go", async () => {
  const season = new Season();
  await season.runUntil("remove");
  season.facts.box.copyEquals = false;
  await expect(season.run("remove", "season-1-final")).rejects.toThrow("The next step is compare, not remove");
  season.facts.box.copyEquals = true;
  expect(await season.run("remove")).toBe(false);
  for (const go of ["yes", "season-1-final", "season-1-final-2026-12-30"])
    await expect(season.run("remove", go)).rejects.toThrow("is not the approval");
  expect(season.ran.some((line) => line.includes("teardown"))).toBe(false);
});

test("the next chain is not made if the node lost its setting on the way", async () => {
  const season = new Season();
  await season.runUntil("chain");
  season.facts.nodeFaults = ["starts the node without --flush-every-n-blocks=1000"];
  await expect(season.run("chain")).rejects.toThrow("The next step is ready, not chain");
  expect(season.facts.box.chain).toBe(null);
});

test("a publish that broke off after its services is run again, though the guardian already answers", async () => {
  const season = new Season();
  await season.runUntil("site");
  season.guardian = true;
  await expect(season.run("players")).rejects.toThrow("The next step is site, not players");
  expect(await season.run("site")).toBe(true);
  expect(await season.run("players")).toBe(true);
});

test("nothing is copied while the relay still owes or holds a payment", async () => {
  const season = new Season();
  await season.run("close");
  for (const relay of [
    { ...PAID, success: false },
    { ...PAID, held: [{}] },
    { ...PAID, shard: { value: { deferred: [{}] } } },
    { ...PAID, shard: null },
  ]) {
    season.relay = relay;
    await expect(season.run("copy")).rejects.toThrow("The next step is paid, not copy");
  }
  season.relay = PAID;
  expect(await season.run("copy")).toBe(true);
});

test("Glory is planned and checked without a go, and only the plan the owner saw is sent", async () => {
  const season = new Season();
  await season.runUntil("carry-eternal");
  const sent = () => season.ran.filter((line) => line.includes("carry.ts send"));
  expect(await season.run("carry-eternal")).toBe(false);
  const approval = season.asked();
  writeFileSync(planFile(directory, "eternal"), readFileSync(planFile(directory, "eternal"), "utf8") + " ");
  await expect(season.run("carry-eternal", approval)).rejects.toThrow("is not the approval");
  expect(sent()).toEqual([]);
  await season.runApproved("carry-eternal");
  expect(sent()).toHaveLength(1);
});

test("a commit without Season 1's saved board starts nothing", async () => {
  const season = new Season();
  season.facts.boardSaved = false;
  await expect(season.run("close")).rejects.toThrow("The next step is board, not close");
  await expect(season.run("board")).rejects.toThrow("season-one.json is not in this commit");
});

test("a copy that stopped is started again before the next step, until it is removed for good", async () => {
  const season = new Season();
  await season.runUntil("chain");
  season.facts.box.copyRuns = false;
  await expect(season.run("chain")).rejects.toThrow("The next step is beside, not chain");
  await season.run("beside");
  expect(await season.run("chain")).toBe(true);
});

test("a command that ends well but leaves its check failing is an error", async () => {
  const season = new Season();
  await expect(runStep(season.steps, { step: "close" }, { ...season.runner, execute: async () => {} })).rejects.toThrow(
    "close ran but its check does not pass",
  );
});

test("the list names the next step, every way back, and runs nothing", async () => {
  const season = new Season();
  await season.run("close");
  season.relay = { ...PAID, held: [{}] };
  season.ran.length = 0;
  await showSteps(season.steps, season.runner);
  expect(season.said.filter((line) => line.includes("way back: "))).toHaveLength(season.steps.length);
  expect(season.said).toContain("   waiting; relay success true, held 1, deferred 0");
  expect(season.said.filter((line) => line === "   after the steps above")).toHaveLength(season.steps.length - 4);
  expect(season.ran).toEqual([]);
});

test("the arguments are one step and its approval, or none", () => {
  expect(changeArguments(["production", "/p"])).toEqual({ environment: "production", directory: "/p", chosen: null });
  expect(changeArguments(["dev", "/p", "--step", "remove", "--go", "x"]).chosen).toEqual({ step: "remove", go: "x" });
  for (const wrong of [["dev"], ["dev", "/p", "--step"], ["dev", "/p", "--go", "x"], ["dev", "/p", "--step", "a", "b"]])
    expect(() => changeArguments(wrong)).toThrow("Usage");
});

test("Season 1's running copy stays until the live site shows its results, even with the owner's go", async () => {
  const season = new Season();
  season.boardShown = false;
  await season.runUntil("results");
  expect([...season.carried]).toEqual(["eternal", "fragments"]);
  await expect(season.run("remove-copy", "yes")).rejects.toThrow("The next step is results, not remove-copy");
  await expect(season.run("results")).rejects.toThrow("the live client does not carry the saved board");
  expect(season.facts.box.copyRuns).toBe(true);
  season.boardShown = true;
  await season.runApproved("remove-copy");
  expect(season.facts.box.copyRuns).toBe(false);
});

test("the live client carries the board only when a file its first page leads to holds it", async () => {
  const board = readFileSync(BOARD_FILE, "utf8");
  const siteOf =
    (files: Record<string, string>) =>
    async (path: string): Promise<string> =>
      files[path] ?? "<!doctype html>";
  const shell = {
    "/": '<script src="/assets/main-1.js">',
    "/assets/main-1.js": 'import("./hall-2.js");import("./main-1.js")',
  };
  const marks = boardMarks(BOARD_FILE);
  expect(await clientCarries(marks, siteOf({ ...shell, "/assets/hall-2.js": board }))).toBe(true);
  expect(await clientCarries(marks, siteOf({ ...shell, "/assets/unused-3.js": board }))).toBe(false);
  await expect(clientCarries(marks, siteOf({}))).rejects.toThrow("names no client file");
});

test("the calendar's way back prints the step's own command, private directory included", () => {
  const calendar = new Season().steps.find(({ id }) => id === "calendar")!;
  const [command] = calendar.commands as Command[];
  expect(command!.argv.slice(0, 4)).toEqual(["pnpm", "run", "season", "production"]);
  expect(command!.argv).toHaveLength(5);
  expect(calendar.wayBack).toEndWith(command!.argv.join(" "));
});

test("unlist ends only once the directory stops answering with the chain it was told to drop", async () => {
  const seen: string[] = [];
  const server = Bun.serve({
    port: 0,
    fetch: (request) => {
      seen.push(`${request.method} ${new URL(request.url).pathname}`);
      if (request.method === "DELETE") return Response.json({});
      return Response.json({ shard: seen.length < 4 ? { chainId: "0x1" } : null });
    },
  });
  try {
    const run = Bun.spawn(["bun", "--no-env-file", "deploy/first/season-change/unlist.ts", server.url.origin], {
      cwd: root,
      env: { ...process.env, OPERATOR_TOKEN: "token" },
    });
    expect(await run.exited).toBe(0);
    expect(seen).toEqual([
      "DELETE /api/directory/shard",
      "GET /api/directory",
      "GET /api/directory",
      "GET /api/directory",
    ]);
  } finally {
    await server.stop(true);
  }
});
