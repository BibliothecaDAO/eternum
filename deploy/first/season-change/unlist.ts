import { setTimeout } from "node:timers/promises";
import { PublicError, reportFailure } from "../errors";

const READS = 20;
const READ_EVERY_MS = 1000;
const HEADERS = { "User-Agent": "realms-deployment/1" };

async function main() {
  const origin = process.argv[2];
  const response = await fetch(`${origin}/api/directory/shard`, {
    method: "DELETE",
    headers: { ...HEADERS, Authorization: `Bearer ${process.env.OPERATOR_TOKEN}` },
  });
  if (!response.ok) throw new PublicError("The directory kept its chain", response.status);
  for (let read = 0; read < READS; read++) {
    if (await listsNoChain(origin!)) return;
    await setTimeout(READ_EVERY_MS);
  }
  throw new PublicError("The directory still answers with its chain, 20 seconds after it was told to drop it");
}

async function listsNoChain(origin: string): Promise<boolean> {
  const response = await fetch(`${origin}/api/directory`, { headers: HEADERS });
  return response.ok && ((await response.json()) as { shard: unknown }).shard === null;
}

main().catch(reportFailure);
