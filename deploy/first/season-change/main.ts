import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { CarryPart } from "../../../apps/realms/scripts/season-one-carry";
import { readHerald } from "../../../packages/core/src/sync/herald-routes";
import { GAME_FAMILIES } from "../../../config/source/common/native-preset-modes";
import { boxSsh } from "../box";
import { accountIdentity } from "../chain";
import { deploymentEnvironment } from "../deploy";
import { PublicError, deploymentStage, reportFailure } from "../errors";
import type { Secrets } from "../platform";
import { PrivateStore } from "../private-store";
import { command, shell } from "../process";
import { deploymentRevision } from "../revision";
import { environments, root, type Target } from "../settings";
import { isBackup } from "../teardown";
import { boardMarks, clientCarries } from "./live-client";
import { missing, needsOf, operatorTokenHash } from "./ready";
import { runStep, showSteps, type Chosen, type Runner } from "./run";
import {
  BOARD_FILE,
  boardIsSaved,
  carryCommand,
  chainIdOf,
  changeSteps,
  expiresHourlyCopies,
  listExpiries,
  nodeFaults,
  type BoxFacts,
  type Change,
  type ChangeFacts,
  type ChangeStep,
  type ChangeSettings,
  type Command,
  type RelayHealth,
} from "./steps";

const USAGE = "Usage: pnpm run season-change dev|production /absolute/private-directory [--step NAME [--go APPROVAL]]";
const SETTINGS_FILE = "season-change.json";
const PROGRESS_FILE = "season-change-progress.json";
const READ_ONLY = "not read";
const NIGHTLY_BACKUP_HOURS_UTC = [8, 9];

type ListedShard = NonNullable<ChangeFacts["listed"]> & { url: string };
type Progress = Partial<Record<NonNullable<ChangeStep["record"]> | "started", string>>;

export function changeArguments(args: string[]) {
  const [environment, directory, ...rest] = args;
  const [stepFlag, step, goFlag, go, ...extra] = rest;
  const wellFormed =
    directory &&
    !extra.length &&
    (rest.length === 0 ||
      (stepFlag === "--step" && step && (rest.length === 2 || (goFlag === "--go" && go !== undefined))));
  if (!wellFormed) throw new PublicError(USAGE);
  const chosen: Chosen | null = step ? { step, ...(go === undefined ? {} : { go }) } : null;
  return { environment: deploymentEnvironment(environment), directory, chosen };
}

export function refuseBackupHours(now: Date) {
  if (NIGHTLY_BACKUP_HOURS_UTC.includes(now.getUTCHours()))
    throw new PublicError("No step runs between 08:00 and 10:00 UTC: the nightly backup holds the box");
}

function readSettings(store: PrivateStore): ChangeSettings {
  const settings = store.read<ChangeSettings>(SETTINGS_FILE);
  const paths = settings && Object.values(settings.archives ?? {});
  if (!isBackup(settings?.backup) || !/^0x[0-9a-f]+$/i.test(settings?.replacedGuardianKey ?? "") || paths?.length !== 3)
    throw new PublicError(
      `${SETTINGS_FILE} in the private directory names the backup, replacedGuardianKey and the three archives`,
    );
  return settings!;
}

async function readFacts(
  { target, ...change }: Change,
  store: PrivateStore,
  missingNow: ChangeFacts["missing"],
): Promise<ChangeFacts> {
  const progress = store.read<Progress>(PROGRESS_FILE) ?? {};
  const deviceGuardian = store.read<Secrets>("secrets.json")?.deviceGuardian;
  const [box, directory, calendar] = await Promise.all([
    readBox(target, change.settings.backup),
    siteJson<{ shard: ListedShard | null }>(target, "/api/directory"),
    siteJson<{ phases: { phase: string; season?: number }[] }>(target, "/api/factory/calendar"),
  ]);
  return {
    box,
    missing: missingNow,
    operatorTokenHash: operatorTokenHash(store),
    nodeFaults: nodeFaults(),
    boardSaved: boardIsSaved(),
    boardShown: () => clientCarries(boardMarks(BOARD_FILE), (path) => siteText(target, path)),
    relay: () => siteJson<RelayHealth>(target, "/api/value/health", [503]),
    listed: directory.shard,
    blitzSeason: () => readBlitzSeason(directory.shard!),
    hourlyCopiesExpire: async () => expiresHourlyCopies(await command(listExpiries)),
    guardianKey: deviceGuardian ? accountIdentity(deviceGuardian).publicKey : null,
    guardianServes: async () => (await site(target, `/api/guardian/${chainIdOf(target.chainName)}`)).ok,
    calendarSeason: calendar.phases.find(({ phase }) => phase === "frontier")?.season ?? null,
    started: progress.started ?? null,
    proofPassed: progress.proof !== undefined,
    osCopyRan: progress["os-copy"] !== undefined,
    copyRemoved: progress["copy-removed"] !== undefined,
    sitePublished: progress.site !== undefined,
    playersNamed: progress.players !== undefined,
    carried: (part) => isCarried(change, store, part),
  };
}

async function readBlitzSeason({ url, games }: ListedShard): Promise<number | null> {
  const { models } = await readHerald(url, "snapshot", { id: games[0]!.game_id, models: ["CurrentSeason"] });
  const seasons = models.find(({ model }) => model === "CurrentSeason")?.rows ?? [];
  const blitz = seasons.find(({ value }) => Number(value.family) === GAME_FAMILIES.blitz);
  return blitz ? Number(blitz.value.season_game_id) : null;
}

async function readBox(target: Target, backup: string): Promise<BoxFacts> {
  const program = readFileSync(join(root, "deploy/first/season-change/box-facts.py"), "utf8");
  return JSON.parse(
    await command({
      argv: boxSsh(target, `python3 - ${shell(target.runDirectory)} ${shell(backup)}`),
      input: program,
    }),
  );
}

const site = (target: Target, path: string) =>
  fetch(`${target.origin}${path}`, {
    redirect: "error",
    headers: { "User-Agent": "realms-deployment/1" },
    signal: AbortSignal.timeout(20_000),
  });

async function siteText(target: Target, path: string): Promise<string> {
  const response = await site(target, path);
  if (!response.ok) throw new PublicError(`${path} does not answer`, response.status);
  return response.text();
}

async function siteJson<T>(target: Target, path: string, alsoRead: number[] = []): Promise<T> {
  const response = await site(target, path);
  if (!response.ok && !alsoRead.includes(response.status))
    throw new PublicError(`${path} does not answer`, response.status);
  return response.json() as Promise<T>;
}

async function isCarried(change: Pick<Change, "directory" | "settings">, store: PrivateStore, part: CarryPart) {
  if (!store.read(`carry-${part}.json`)) return false;
  try {
    await command(carryCommand(change, "read-back", part));
    return true;
  } catch {
    return false;
  }
}

function executeWith(store: PrivateStore) {
  return ({ argv, input, operator }: Command) =>
    new Promise<void>((resolve, reject) => {
      const child = spawn(argv[0]!, argv.slice(1), {
        cwd: root,
        env: {
          ...process.env,
          ...(operator ? { OPERATOR_TOKEN: store.read<Secrets>("secrets.json")!.operator } : {}),
        },
        stdio: [input === undefined ? "ignore" : "pipe", "inherit", "inherit"],
      });
      child.on("error", reject);
      child.on("close", (code) =>
        code === 0 ? resolve() : reject(new PublicError(`${argv.slice(0, 4).join(" ")} stopped with ${code}`)),
      );
      child.stdin?.end(input);
    });
}

async function main() {
  const { environment, directory, chosen } = changeArguments(process.argv.slice(2));
  process.umask(0o077);
  const store = new PrivateStore(directory, root, chosen !== null);
  const change: Change = {
    environment,
    target: environments[environment],
    directory: store.directory,
    settings: readSettings(store),
    revision: chosen ? await deploymentRevision(environment) : READ_ONLY,
    today: new Date().toISOString().slice(0, 10),
  };
  const steps = changeSteps(change);
  let checked: Promise<string[]> | undefined;
  const missingNow = () => (checked ??= missing(needsOf(change, store)));
  const note = (noted: Progress) => store.write(PROGRESS_FILE, { ...store.read<Progress>(PROGRESS_FILE), ...noted });
  const runner: Runner = {
    execute: executeWith(store),
    read: () => readFacts(change, store, missingNow),
    start: (step) => note({ started: step }),
    finish: () => note({ started: undefined }),
    record: (what) => note({ [what]: new Date().toISOString() }),
    output: console.log,
  };
  if (!chosen) return showSteps(steps, runner);
  deploymentStage(chosen.step);
  if (environment === "production") refuseBackupHours(new Date());
  await runStep(steps, chosen, runner);
}

if (import.meta.main) main().catch(reportFailure);
