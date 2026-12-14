import { accountIdentity, type Keys } from "./chain";
import { PublicError } from "./errors";
import { shardInputs, type Target } from "./settings";

export function requireServiceKeys(
  target: Target,
  keys: Pick<Keys, "launcher" | "shardRelay">,
  recorded: ReturnType<typeof shardInputs> = shardInputs(target),
) {
  const expected = {
    launcher_public_key: accountIdentity(keys.launcher).publicKey,
    relay_public_key: accountIdentity(keys.shardRelay).publicKey,
  };
  const { launcher_public_key, relay_public_key } = recorded;
  if (JSON.stringify({ launcher_public_key, relay_public_key }) === JSON.stringify(expected)) return;
  throw new PublicError(
    `deploy/release/${target.environment}.json must name the services' own public keys: ${JSON.stringify(expected)}`,
  );
}
