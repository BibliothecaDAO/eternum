import { PublicError, reportFailure } from "../errors";

async function main() {
  const response = await fetch(`${process.argv[2]}/api/directory/shard`, {
    method: "DELETE",
    headers: { "User-Agent": "realms-deployment/1", Authorization: `Bearer ${process.env.OPERATOR_TOKEN}` },
  });
  if (!response.ok) throw new PublicError("The directory kept its chain", response.status);
}

main().catch(reportFailure);
