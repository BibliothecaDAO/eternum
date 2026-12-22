import { boxCommand } from "../box";
import { deploymentEnvironment } from "../deploy";
import { reportFailure } from "../errors";
import { deploymentRevision } from "../revision";
import { environments } from "../settings";

async function main() {
  const [name, gameId] = process.argv.slice(2);
  const environment = deploymentEnvironment(name);
  const invocation = `open-blitz-season ${environment} ${Number(gameId)}`;
  console.log(await boxCommand(environments[environment], await deploymentRevision(environment), invocation));
}

main().catch(reportFailure);
