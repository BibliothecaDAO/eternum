import { boxCommand } from "./box";
import { deploymentRevision } from "./revision";
import { environments, type Environment } from "./settings";
import { reportFailure } from "./deploy";
import { PublicError, deploymentStage } from "./errors";
import { shell } from "./process";
import { isBackup } from "./teardown";

const USAGE = "Usage: pnpm run restore dev|production /opt/athanor/backups/NAME";

export function restoreArguments(args: string[]): { environment: Environment; invocation: string } {
  const [environment, backup, ...extra] = args;
  if ((environment === "dev" || environment === "production") && isBackup(backup) && !extra.length)
    return { environment, invocation: `restore ${environment} ${shell(backup)}` };
  throw new PublicError(USAGE);
}

async function main() {
  const { environment, invocation } = restoreArguments(process.argv.slice(2));
  deploymentStage(`restore ${environment}`);
  console.log(await boxCommand(environments[environment], await deploymentRevision(environment), invocation));
}

if (import.meta.main) main().catch(reportFailure);
