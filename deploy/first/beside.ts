import { boxCommand } from "./box";
import { deploymentRevision } from "./revision";
import { environments, type Environment } from "./settings";
import { reportFailure } from "./deploy";
import { PublicError, deploymentStage } from "./errors";
import { shell } from "./process";
import { isBackup } from "./teardown";

const USAGE =
  "Usage: pnpm run beside start|compare dev|production /opt/athanor/backups/NAME | pnpm run beside remove dev|production";

export function besideArguments(args: string[]): { environment: Environment; invocation: string } {
  const [action, environment, backup, ...extra] = args;
  if ((environment === "dev" || environment === "production") && !extra.length) {
    if (action === "remove" && backup === undefined) return { environment, invocation: `beside remove ${environment}` };
    if ((action === "start" || action === "compare") && isBackup(backup))
      return { environment, invocation: `beside ${action} ${environment} ${shell(backup)}` };
  }
  throw new PublicError(USAGE);
}

async function main() {
  const { environment, invocation } = besideArguments(process.argv.slice(2));
  deploymentStage(invocation);
  console.log(await boxCommand(environments[environment], await deploymentRevision(environment), invocation));
}

if (import.meta.main) main().catch(reportFailure);
