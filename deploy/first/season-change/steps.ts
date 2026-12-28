import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { CarryPart } from "../../../apps/realms/scripts/season-one-carry";
import { isSeasonGame } from "../../../packages/types/src/constants/seasons";
import { boxSsh } from "../box";
import { PublicError } from "../errors";
import type { Observation } from "../run";
import { root, type Environment, type Target } from "../settings";
import provable from "./provable.json";

export interface ChangeSettings {
  backup: string;
  replacedGuardianKey: string;
  archives: { seasonOne: string; seasonZero: string; devconHolders: string };
  blitz?: boolean;
}

export interface BoxFacts {
  chain: string | null;
  initialized: boolean;
  writesClosed: boolean;
  head: number | null;
  osCopyHead: number | null;
  copyTaken: boolean;
  copyChain: string | null;
  copyRuns: boolean;
  copyEquals: boolean;
  removedAfter: string[];
  originalKept: boolean;
  cosignerChains: string[];
  checkoutChanges: string[];
  missing: string[];
  backupUnits: string | null;
  backupTimerActive: boolean;
  backedUpSinceInstalled: boolean;
  alertsWebhook: boolean;
  alertsTimerActive: boolean;
  alertsChecked: boolean;
  operatorTokenHash: string | null;
  freeGigabytes: number;
  availableMemoryGigabytes: number;
}

export interface RelayHealth {
  success: boolean;
  held: unknown[];
  shard: { value?: { deferred?: unknown[] } } | null;
}

export interface ChangeFacts {
  box: BoxFacts;
  missing: () => Promise<string[]>;
  operatorTokenHash: string;
  nodeFaults: string[];
  boardSaved: boolean;
  boardShown: () => Promise<boolean>;
  relay: () => Promise<RelayHealth>;
  listed: { chainId: string; games: { game_id: number; name: string }[] } | null;
  blitzSeason: () => Promise<number | null>;
  bucketDeletions: () => Promise<string[]>;
  guardianKey: string | null;
  guardianServes: () => Promise<boolean>;
  calendarSeason: number | null;
  proofPassed: boolean;
  osCopyRan: boolean;
  started: string | null;
  copyRemoved: boolean;
  sitePublished: boolean;
  playersNamed: boolean;
  carried: (part: CarryPart) => Promise<boolean>;
}

export interface Command {
  argv: string[];
  input?: string;
  operator?: true;
}

export interface ChangeStep {
  id: string;
  does: string;
  wayBack: string;
  look: (facts: ChangeFacts) => Observation | Promise<Observation>;
  commands: Command[] | ((facts: ChangeFacts) => Command[]);
  dryRun?: Command[];
  approve?: () => Approval;
  record?: "proof" | "os-copy" | "copy-removed" | "players" | "site";
}

export interface Approval {
  of: string;
  token: string;
}

export interface Change {
  environment: Environment;
  target: Target;
  directory: string;
  settings: ChangeSettings;
  revision: string;
  today: string;
}

const NEXT_SEASON = 2;
const NO_WAY_BACK = "none";
export const BLITZ_UNDECIDED = "season-change.json does not say whether Blitz opens this season: blitz, true or false";
export const BOARD_FILE = join(root, "packages/core/src/sync/season-archives/season-one.json");

const BACKUP_BUCKET = "eternum-backups";
const HOURLY_EXPIRY = "hourly-expire";
const HOURLY_COPIES = "hourly-";
const BACKUP_UNITS = ["shard-backup.service", "shard-backup.timer"].map((unit) => `deploy/athanor/host/${unit}`);
const ALARM_UNITS = ["payout-alerts.service", "payout-alerts.timer"].map((unit) => `deploy/athanor/cosigner/${unit}`);

const fromRoot = (path: string) => readFileSync(join(root, path), "utf8");

export function nodeFaults(
  compose = fromRoot("deploy/shard/compose.yml"),
  chainConfig = fromRoot("deploy/athanor/chain-config.yaml"),
): string[] {
  const { services } = Bun.YAML.parse(compose) as { services: { madara: { command: string[] } } };
  const config = Bun.YAML.parse(chainConfig) as Record<string, unknown>;
  return [
    ...provable.flags
      .filter((flag) => !services.madara.command.includes(flag))
      .map((flag) => `deploy/shard/compose.yml starts the node without ${flag}`),
    ...Object.entries(provable.config)
      .filter(([key, value]) => config[key] !== value)
      .map(([key, value]) => `deploy/athanor/chain-config.yaml gives ${key} another value than ${value}`),
  ];
}

export const boardIsSaved = () => existsSync(BOARD_FILE);
export const chainIdOf = (name: string) => `0x${Buffer.from(name, "ascii").toString("hex")}`;
export const planFile = (directory: string, part: CarryPart) => join(directory, `carry-${part}.json`);

const lifecycle = (action: "add" | "list", ...rest: string[]): Command => ({
  argv: [
    "pnpm",
    "--dir",
    "apps/realms",
    "exec",
    "wrangler",
    "r2",
    "bucket",
    "lifecycle",
    action,
    BACKUP_BUCKET,
    ...rest,
  ],
});
export const listExpiries = lifecycle("list");

const BUCKET_DELETES = { [HOURLY_COPIES]: "after 1 days", "nightly-": "after 7 days" };

export function bucketDeletions(listed: string): string[] {
  return listed.split(/\n\s*\n/).flatMap((rule) => {
    const said = (label: string) => new RegExp(`^${label}:\\s+(.*?)\\s*$`, "m").exec(rule)?.[1] ?? `no ${label}`;
    const deletes = /Expire objects ([^,\n]+)/.exec(rule);
    return deletes && said("enabled") !== "No" ? [`${said("prefix")} ${deletes[1]!.trim()}`] : [];
  });
}

function bucketDeletesOnlyOldCopies(deletions: string[]): Observation {
  const planned = Object.entries(BUCKET_DELETES).map(([prefix, age]) => `${prefix} ${age}`);
  const wrong = deletions.filter((deletion) => !planned.includes(deletion));
  if (wrong.length)
    return waiting(
      `STOP: ${BACKUP_BUCKET} has a rule that deletes ${wrong.join(" and ")}, and may only delete ${planned.join(" and ")}. ` +
        "Remove that rule by hand now: it could delete other backups",
    );
  return look(deletions.includes(planned[0]!), `the bucket deletes only ${deletions.join(" and ")}`, "no such rule");
}

export const backupUnits = () => createHash("sha256").update(BACKUP_UNITS.map(fromRoot).join("")).digest("hex");

const seasonGame = (listed: ChangeFacts["listed"]) => listed?.games.find(({ name }) => isSeasonGame(name));

const pnpm = (...argv: string[]): Command => ({ argv: ["pnpm", "run", ...argv] });

const carryScript = ({ archives }: ChangeSettings, action: string, ...rest: string[]) => [
  "bun",
  "--no-env-file",
  join(root, "apps/realms/scripts/season-one-carry.ts"),
  action,
  archives.seasonOne,
  archives.seasonZero,
  archives.devconHolders,
  ...rest,
];

export const checkGloryCommand = ({ settings }: Pick<Change, "settings">): Command => ({
  argv: carryScript(settings, "check-glory"),
});

export const carryCommand = (
  { directory, settings }: Pick<Change, "directory" | "settings">,
  action: "plan" | "check" | "send" | "read-back",
  part: CarryPart,
  origin?: string,
): Command => ({
  argv: carryScript(settings, action, ...(origin ? [part, origin] : []), planFile(directory, part)),
  ...(action === "send" ? { operator: true } : {}),
});

const done = (detail: string): Observation => ({ done: true, detail });
const needed = (detail: string): Observation => ({ done: false, detail });
const waiting = (detail: string): Observation => ({ done: false, waiting: detail, detail });
const look = (isDone: boolean, yes: string, no: string) => (isDone ? done(yes) : needed(no));

const emptied = async (relay: ChangeFacts["relay"]) => {
  const { success, held, shard } = await relay();
  const deferred = shard?.value?.deferred;
  return success && held.length === 0 && Array.isArray(deferred) && deferred.length === 0
    ? done("nothing is held or deferred")
    : waiting(`relay success ${success}, held ${held.length}, deferred ${deferred?.length ?? "not read"}`);
};

export function changeSteps(change: Change): ChangeStep[] {
  const { environment, target, directory, settings, revision, today } = change;
  const { backup } = settings;
  const nextChain = chainIdOf(target.chainName);
  const originalGone = ({ box }: ChangeFacts) => box.removedAfter.length > 0;
  const originalStopped = (facts: ChangeFacts) =>
    originalGone(facts) || (facts.started === "remove" && facts.box.head === null);
  const beforeRemoval =
    (observe: ChangeStep["look"]): ChangeStep["look"] =>
    (facts) =>
      originalStopped(facts) ? done("Season 1's own shard is stopped") : observe(facts);

  const carry = (part: CarryPart, does: string, wayBack: string): ChangeStep => ({
    id: `carry-${part}`,
    does,
    wayBack,
    look: async ({ carried }) =>
      look(
        await carried(part),
        "every row is read back from the chain",
        "planned, checked, then sent on the owner's go",
      ),
    dryRun: [carryCommand(change, "plan", part, target.origin), carryCommand(change, "check", part)],
    commands: [
      carryCommand(change, "check", part),
      carryCommand(change, "send", part),
      carryCommand(change, "read-back", part),
    ],
    approve: () => planApproval(directory, part),
  });

  const seasonCommand = pnpm("season", environment, directory);
  return [
    {
      id: "ready",
      does: "Everything a later step needs is in place, before anything is closed or stopped",
      wayBack: "not needed",
      look: async (facts) => {
        const { missing, box, operatorTokenHash, nodeFaults } = facts;
        if (nodeFaults.length) return waiting(nodeFaults.join("; "));
        if (originalStopped(facts)) return done("Season 1's own shard is stopped");
        const lacking = [
          ...(await missing()),
          ...box.missing.map((path) => `the box lacks ${path}`),
          ...(box.operatorTokenHash === operatorTokenHash
            ? []
            : ["the box's operator token is not the one in secrets.json"]),
          ...(environment === "production" && !box.alertsWebhook
            ? ["the box lacks the owner's Discord channel for step alarm; pnpm run setup installs it"]
            : []),
        ];
        return lacking.length ? waiting(lacking.join("; ")) : done("nothing is missing");
      },
      commands: [],
    },
    {
      id: "board",
      does: "Season 1's final board is in this commit: the next client cannot open its game",
      wayBack: "not needed",
      look: ({ boardSaved }) =>
        boardSaved ? done("saved in the app") : waiting("season-one.json is not in this commit"),
      commands: [],
    },
    {
      id: "close",
      does: "Season 1's chain takes no more writes",
      wayBack: `pnpm run final-copy reopen ${environment}`,
      look: beforeRemoval(({ box }) => look(box.writesClosed, "writes are closed", "writes are open")),
      commands: [pnpm("final-copy", "close", environment)],
    },
    {
      id: "paid",
      does: "Everything owed on Season 1's chain is paid",
      wayBack: `pnpm run final-copy reopen ${environment}`,
      look: beforeRemoval(({ relay, listed }) =>
        listed === null ? done("it was paid before the chain was unlisted") : emptied(relay),
      ),
      commands: [],
    },
    {
      id: "copy",
      does: "A final copy is taken, proven to restore and kept off the box",
      wayBack: `pnpm run final-copy reopen ${environment}; the copy stays, unused`,
      look: ({ box }) => look(box.copyTaken, `${backup} is taken whole`, `${box.freeGigabytes} GB free on the box`),
      commands: [pnpm("final-copy", "take", environment, backup)],
    },
    {
      id: "beside",
      does: "The copy runs beside the original",
      wayBack: `pnpm run final-copy remove ${environment}`,
      look: ({ box, copyRemoved, started }) =>
        copyRemoved || started === "remove-copy"
          ? done("removed after the carry")
          : look(
              box.copyRuns,
              `${box.copyChain} runs beside`,
              `${box.availableMemoryGigabytes} GB of memory available`,
            ),
      commands: [pnpm("final-copy", "start", environment, backup)],
    },
    {
      id: "compare",
      does: "The copy holds every row the original holds",
      wayBack: `pnpm run final-copy remove ${environment}`,
      look: beforeRemoval(({ box }) => look(box.copyEquals, "no row differs", "not compared")),
      commands: [pnpm("final-copy", "compare", environment, backup)],
    },
    {
      id: "unlist",
      does: "The directory stops naming Season 1's chain, so open pages show no game rather than a failure",
      wayBack: "publish the earlier commit: it lists the chain again",
      look: ({ listed }) =>
        look(listed === null || BigInt(listed.chainId) === BigInt(nextChain), "not listed", `lists ${listed?.chainId}`),
      commands: [unlistCommand(target)],
    },
    {
      id: "remove",
      does: "Season 1's own shard stops and its data is kept aside; the site has no game until the chain step",
      wayBack: `until the chain step: pnpm run final-copy put-back ${environment}`,
      look: (facts) =>
        look(
          originalGone(facts),
          "stopped after its copy verified",
          `still runs, ${facts.box.freeGigabytes} GB free on the box`,
        ),
      commands: [pnpm("teardown", environment, backup)],
      approve: () => ({
        of: `stopping Season 1's own shard today, ${today} UTC, after ${backup}`,
        token: `${backup.split("/").at(-1)!}-${today}`,
      }),
    },
    {
      id: "guardian",
      does: "New devices are approved with a new key",
      wayBack: "the replaced key stays in the private directory",
      look: ({ guardianKey }) =>
        look(
          guardianKey !== null && BigInt(guardianKey) !== BigInt(settings.replacedGuardianKey),
          `public key ${guardianKey}`,
          "the key of Season 1's chain is still in use",
        ),
      commands: [pnpm("device-guardian", environment, directory, settings.replacedGuardianKey, "--apply")],
    },
    {
      id: "site",
      does: "The site and its services know the new chain",
      wayBack: "publish the earlier commit",
      look: async ({ sitePublished, guardianServes }) =>
        look(
          sitePublished && (await guardianServes()),
          `published whole, and the guardian answers for ${target.chainName}`,
          "not published whole",
        ),
      commands: [pnpm("deploy:cloudflare", environment, directory)],
      record: "site",
    },
    {
      id: "players",
      does: "The site names Season 1's players on its saved board",
      wayBack: "not needed: a second send changes nothing",
      look: ({ playersNamed }) => look(playersNamed, "sent", "not sent"),
      commands: [
        {
          argv: [
            "bun",
            "--no-env-file",
            join(root, "apps/realms/scripts/season-one-board.ts"),
            "players",
            settings.archives.seasonOne,
            target.origin,
          ],
          operator: true,
        },
      ],
      record: "players",
    },
    {
      id: "chain",
      does: `${target.chainName} is made`,
      wayBack: `until the directory lists it: close it, take a backup of its own, pnpm run teardown ${environment} BACKUP; then this step again, or pnpm run final-copy put-back ${environment}`,
      look: ({ box }) =>
        look(
          box.chain === target.chainName && box.initialized,
          `${target.chainName} runs`,
          `the box holds ${box.chain}`,
        ),
      commands: [pnpm("deploy", environment)],
    },
    {
      id: "list",
      does: `The site opens on ${target.chainName}: permanent from here`,
      wayBack: `${NO_WAY_BACK}: only upgrades`,
      look: ({ listed }) =>
        look(
          listed !== null && BigInt(listed.chainId) === BigInt(nextChain),
          "listed",
          `lists ${listed?.chainId ?? "no chain"}`,
        ),
      commands: [pnpm("deploy:cloudflare", environment, directory)],
      approve: () => ({
        of: `opening the site on ${target.chainName} for good today, ${today} UTC: Season 1's own shard cannot be put back after it`,
        token: `${target.chainName}-${today}`,
      }),
    },
    {
      id: "proof",
      does: "The chain can take proofs later, and the box refuses to make it a second time",
      wayBack: "not needed: nothing changes",
      look: ({ proofPassed }) => look(proofPassed, "provable, and refused with every volume the same", "not tried"),
      commands: [{ argv: ["bash", join(root, "deploy/first/season-change/genesis-proof.sh"), environment] }],
      record: "proof",
    },
    {
      id: "co-signer",
      does: `Payouts are signed from ${target.chainName}`,
      wayBack: "its earlier settings, by hand",
      look: ({ box }) => {
        if (box.cosignerChains.length === 1 && BigInt(box.cosignerChains[0]!) === BigInt(nextChain))
          return done(`signs for ${target.chainName}`);
        if (box.checkoutChanges.length)
          return waiting(
            `the box's /opt/eternum has changed files, so it cannot move to this commit: ${box.checkoutChanges.join(", ")}; put each back with git checkout HEAD -- FILE`,
          );
        return needed(`signs for ${box.cosignerChains.join(", ") || "no chain"}`);
      },
      commands: [cosignerCommand(target, "prepare", revision), cosignerCommand(target, "chain", target.chainName)],
    },
    ...(environment === "production" ? [osCopy(target), ...hourlyBackups(target), payoutAlarm(target)] : []),
    carry("eternal", "Glory and skins are carried", `${NO_WAY_BACK}: an account's first Glory amount is final`),
    {
      id: "calendar",
      does: `Season ${NEXT_SEASON}'s dates are in the calendar`,
      wayBack: `until the opening: new dates in inputs.json, then ${seasonCommand.argv.join(" ")}`,
      look: ({ calendarSeason }) =>
        look(
          calendarSeason === NEXT_SEASON,
          `season ${NEXT_SEASON}`,
          `season ${calendarSeason ?? "none"}; dates from inputs.json`,
        ),
      commands: [seasonCommand],
    },
    {
      id: "opening",
      does: `Season ${NEXT_SEASON}'s game opens by itself at its start`,
      wayBack: "not needed",
      look: ({ listed }) => {
        const season = seasonGame(listed);
        return season ? done(`${season.name}, game ${season.game_id}`) : waiting("the game is not open yet");
      },
      commands: [],
    },
    ...(environment === "dev" ? [osCopy(target)] : []),
    {
      id: "blitz",
      does: "Blitz's season is the game just opened, or Blitz stays closed: its swords and shields are sold with it",
      wayBack: `${NO_WAY_BACK}: only another game can take its place`,
      look: async ({ listed, blitzSeason }) => {
        if (settings.blitz === undefined) return waiting(BLITZ_UNDECIDED);
        if (!settings.blitz) return done("Blitz stays closed, as season-change.json says");
        const named = await blitzSeason();
        return look(
          named === seasonGame(listed)!.game_id,
          `game ${named}`,
          `Blitz's season is ${named ?? "not named"}`,
        );
      },
      commands: ({ listed }) => [
        {
          argv: [
            "bun",
            "--no-env-file",
            join(root, "deploy/first/season-change/blitz-season.ts"),
            environment,
            String(seasonGame(listed)!.game_id),
          ],
        },
      ],
      approve: () => ({
        of: `naming the game just opened as Blitz's season for good today, ${today} UTC`,
        token: `${target.chainName}-blitz-${today}`,
      }),
    },
    carry("fragments", "Fragments are carried into the game", "not needed: a second send changes nothing"),
    {
      id: "results",
      does: "The live site shows Season 1's results from the saved board, so they outlive its chain",
      wayBack: "not needed: nothing changes",
      look: async ({ boardShown }) =>
        (await boardShown())
          ? done("the live client carries the saved board")
          : waiting("the live client does not carry the saved board: publish the launcher's place for it first"),
      commands: [],
    },
    {
      id: "remove-copy",
      does: "Season 1's running copy and the data kept aside are deleted; the backups stay",
      wayBack: `pnpm run final-copy start ${environment} ${backup}`,
      look: ({ box, copyRemoved }) => look(copyRemoved && !box.originalKept, "deleted", "still on the box"),
      commands: [pnpm("final-copy", "remove", environment), pnpm("final-copy", "delete-kept", environment)],
      approve: () => ({
        of: "deleting Season 1's running copy and kept data after the carry",
        token: `${backup.split("/").at(-1)!}-carried`,
      }),
      record: "copy-removed",
    },
  ];
}

const UNDO_BLOCKS = 9_000;
const isTooLate = (head: number) => head - 1 >= UNDO_BLOCKS;
const TOO_LATE = `TOO LATE for the first blocks: block 1 is more than ${UNDO_BLOCKS} blocks old, so they can never be proven`;

const osCopy = (target: Target): ChangeStep => {
  const folder = `/opt/athanor/backups/os-check-${target.chainName}`;
  return {
    id: "os-copy",
    does: "A copy of the first blocks is kept for the Starknet OS check, while the node can still undo them",
    wayBack: `delete ${folder} on the box: it holds the chain's VRF key`,
    look: ({ box, osCopyRan }) => {
      if (box.osCopyHead !== null && !isTooLate(box.osCopyHead)) return done(`blocks 0 to ${box.osCopyHead}`);
      if (osCopyRan) return done("no copy of the first blocks on the box: deleted since, or it was too late");
      if (box.head === null) return waiting("the node does not answer");
      return needed(isTooLate(box.head) ? TOO_LATE : `block ${box.head}, at the latest ${UNDO_BLOCKS}`);
    },
    commands: ({ box }) => [
      isTooLate(box.head!)
        ? { argv: ["echo", `${TOO_LATE}. No copy is taken; the change goes on.`] }
        : {
            argv: boxSsh(
              target,
              `sudo -n python3 /opt/eternum/deploy/shard/backup.py keep ${target.box} ${target.runDirectory}/data ${folder}`,
            ),
          },
    ],
    record: "os-copy",
  };
};

const hourlyBackups = (target: Target): ChangeStep[] => [
  {
    id: "expiry",
    does: "The bucket deletes hourly copies after a day, before the first one is sent",
    wayBack: `wrangler r2 bucket lifecycle remove ${BACKUP_BUCKET} --name ${HOURLY_EXPIRY}`,
    look: async ({ bucketDeletions }) => bucketDeletesOnlyOldCopies(await bucketDeletions()),
    commands: [lifecycle("add", HOURLY_EXPIRY, HOURLY_COPIES, "--expire-days", "1", "--force")],
  },
  {
    id: "backups",
    does: "The box backs the new chain up with this commit's own service and timer, and its first copy is made, tested and sent",
    wayBack: "the earlier commit's two files, installed the same way",
    look: ({ box }) => {
      if (box.backupUnits !== backupUnits()) return needed("other files than this commit's");
      if (!box.backupTimerActive) return needed("the timer is not active");
      return look(box.backedUpSinceInstalled, "a copy passed since its files were installed", "no copy has passed yet");
    },
    commands: [
      {
        argv: boxSsh(target, "bash", "-s"),
        input: `set -euo pipefail
sudo -n install -m 0644 ${BACKUP_UNITS.map((unit) => `/opt/eternum/${unit}`).join(" ")} /etc/systemd/system/
sudo -n systemctl daemon-reload
sudo -n systemctl enable shard-backup.timer
sudo -n systemctl restart shard-backup.timer
sudo -n systemctl start shard-backup.service
`,
      },
    ],
  },
];

const payoutAlarm = (target: Target): ChangeStep => ({
  id: "alarm",
  does: "The box tells the owner's channel when a payout waits or a backup is late, checked every minute",
  wayBack: "sudo systemctl disable --now payout-alerts.timer on the box",
  look: ({ box }) => {
    if (!box.alertsTimerActive) return needed("the timer is not active");
    return look(box.alertsChecked, "a check passed in the last two minutes", "no check passed in the last two minutes");
  },
  commands: [
    {
      argv: boxSsh(target, "bash", "-s"),
      input: `set -euo pipefail
sudo -n install -m 0644 ${ALARM_UNITS.map((unit) => `/opt/eternum/${unit}`).join(" ")} /etc/systemd/system/
sudo -n systemctl daemon-reload
sudo -n systemctl enable payout-alerts.timer
sudo -n systemctl restart payout-alerts.timer
sudo -n systemctl start payout-alerts.service
`,
    },
  ],
});

const unlistCommand = ({ origin }: Target): Command => ({
  argv: ["bun", "--no-env-file", join(root, "deploy/first/season-change/unlist.ts"), origin],
  operator: true,
});

const cosignerCommand = (target: Target, action: "prepare" | "chain", value: string): Command => ({
  argv: ["ssh", "-o", "BatchMode=yes", target.box, "bash", "-s", "--", action, value],
  input: readFileSync(join(root, "deploy/athanor/cosigner/install.sh"), "utf8"),
});

function planApproval(directory: string, part: CarryPart): Approval {
  const file = planFile(directory, part);
  if (!existsSync(file)) throw new PublicError(`No plan of ${part} yet`);
  return {
    of: `sending the plan ${file}`,
    token: createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 12),
  };
}
