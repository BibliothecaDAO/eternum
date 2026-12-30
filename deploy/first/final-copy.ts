import { boxCommand } from "./box";
import { deploymentRevision } from "./revision";
import { environments, type Environment } from "./settings";
import { reportFailure } from "./deploy";
import { PublicError, deploymentStage } from "./errors";
import { shell } from "./process";
import { isBackup } from "./teardown";

const USAGE =
  "Usage: pnpm run final-copy close|reopen|remove|put-back|delete-kept dev|production | pnpm run final-copy take|start|compare dev|production /opt/athanor/backups/NAME";

export function finalCopyArguments(args: string[]): { environment: Environment; invocation: string } {
  const [action, environment, backup, ...extra] = args;
  if ((environment === "dev" || environment === "production") && !extra.length) {
    if (["close", "reopen", "remove", "put-back", "delete-kept"].includes(action!) && backup === undefined)
      return { environment, invocation: `final-copy ${action} ${environment}` };
    if (["take", "start", "compare"].includes(action!) && isBackup(backup))
      return { environment, invocation: `final-copy ${action} ${environment} ${shell(backup)}` };
  }
  throw new PublicError(USAGE);
}

async function main() {
  const { environment, invocation } = finalCopyArguments(process.argv.slice(2));
  deploymentStage(invocation);
  console.log(await boxCommand(environments[environment], await deploymentRevision(environment), invocation));
}

if (import.meta.main) main().catch(reportFailure);
