import { deploymentRevision } from "./revision";
import { boxCommand, nativeDocument } from "./box";
import { refusedByName } from "./dates";
import { deploymentEnvironment } from "./deploy";
import { deploymentStage, PublicError, reportFailure } from "./errors";
import { PrivateStore } from "./private-store";
import type { Secrets } from "./platform";
import { environments, root, type Target } from "./settings";
import type { FactoryRunRecord } from "../../apps/launch-service/src/operator-api";
import { blitzRequest, testnetRequest } from "../../apps/launch-service/src/schemas";
import { readRoster } from "../../config/deployer/clean/world/native/blitz-roster";

const USAGE = "Usage: pnpm run games <dev|production> /absolute/private-directory";
const GAMES = "games.json";
const LAUNCH_WAIT_MS = 300_000;

export interface OpenGames {
  frontier: { startsAt: string; endsAt: string; speed: number };
  blitz: { startsAt: string; players: string[] };
}

type Operator = (path: string, body?: object) => Promise<FactoryRunRecord>;

export function readOpenGames(store: Pick<PrivateStore, "read">, target: Pick<Target, "worker">): OpenGames {
  const games = store.read<Partial<OpenGames>>(GAMES);
  const { frontier, blitz } = games ?? {};
  const dates = [frontier?.startsAt, frontier?.endsAt, blitz?.startsAt];
  if (!dates.every((date) => typeof date === "string" && Number.isFinite(Date.parse(date))))
    throw new PublicError(`Save the Frontier start and end and the Blitz start in ${GAMES} first`);
  if (!Number.isSafeInteger(frontier!.speed)) throw new PublicError(`Save the Frontier speed in ${GAMES} first`);
  checkPlayers(blitz!.players);
  const [startsAt, endsAt, blitzStartsAt] = dates.map((date) => Date.parse(date!)) as [number, number, number];
  refusedByName(() => {
    testnetRequest({ startsAt, endsAt, speed: frontier!.speed }, target.worker);
    blitzRequest(blitzStartsAt);
  });
  return games as OpenGames;
}

function checkPlayers(players: unknown) {
  try {
    readRoster(Array.isArray(players) ? players : []);
  } catch (error) {
    throw new PublicError(`${GAMES}: ${(error as Error).message}`);
  }
}

const operatorOf =
  (target: Target, token: string): Operator =>
  async (path, body) => {
    const response = await fetch(`${target.origin}/api/factory/${path}`, {
      method: body ? "POST" : "GET",
      redirect: "error",
      headers: {
        "User-Agent": "realms-deployment/1",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
    const answer = (await response.json().catch(() => null)) as (FactoryRunRecord & { error?: string }) | null;
    if (!response.ok || !answer) throw new PublicError(answer?.error ?? "The launch service did not answer");
    return answer;
  };

export async function openGame(operator: Operator, route: string, body: object, pause = Bun.sleep): Promise<number> {
  let run = await operator(route, body);
  for (let waited = 0; run.status !== "complete"; waited += 2_000) {
    if (run.status === "attention")
      throw new PublicError(`${run.gameName} was not created: the launch service has why`);
    if (waited >= LAUNCH_WAIT_MS) throw new PublicError(`${run.gameName} is still waiting; run this command again`);
    await pause(2_000);
    run = await operator(`runs/${run.environment}/${run.gameName}`);
  }
  if (!run.artifacts.gameId) throw new PublicError(`${run.gameName} has no game id`);
  return run.artifacts.gameId;
}

async function runHalf(script: string, ...args: string[]) {
  const child = Bun.spawn(["bun", "--no-env-file", `deploy/first/${script}`, ...args], {
    cwd: root,
    stdin: "ignore",
    stdout: "inherit",
    stderr: "inherit",
  });
  if ((await child.exited) !== 0) throw new PublicError(`${script} stopped; nothing after it ran`);
}

async function main() {
  const [name, directory, ...extra] = process.argv.slice(2);
  if (!directory || extra.length) throw new PublicError(USAGE);
  const environment = deploymentEnvironment(name);
  const target = environments[environment];
  const store = new PrivateStore(directory, root);
  const secrets = store.read<Secrets>("secrets.json");
  if (!secrets) throw new PublicError("Service credentials are missing; run setup with --apply first");
  const games = readOpenGames(store, target);
  const revision = await deploymentRevision(environment);

  await runHalf("deploy.ts", environment);
  await runHalf("cloudflare.ts", environment, directory);

  deploymentStage("open games");
  const { shard } = (await nativeDocument(target))!;
  const link = (gameId: number) => `${target.origin}/g/${shard.chainId}/${gameId}`;
  const operator = operatorOf(target, secrets.operator);
  const frontier = await openGame(operator, "testnet-games", games.frontier);
  console.log(`Frontier is open: ${link(frontier)}`);
  deploymentStage("name the Blitz season");
  console.log(await boxCommand(target, revision, `open-blitz-season ${environment} ${frontier}`));
  const blitz = await openGame(operator, "blitz-games", { startsAt: games.blitz.startsAt });
  deploymentStage("record the Blitz players");
  console.log(
    await boxCommand(target, revision, `record-blitz-roster ${environment} ${blitz} ${games.blitz.players.join(" ")}`),
  );
  console.log(`Blitz is open, and the value relay seats its players at its next minute: ${link(blitz)}`);
}

if (import.meta.main) main().catch(reportFailure);
