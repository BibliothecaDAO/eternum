import { evmNodeUrlsOf } from "../../apps/realms/server/evm-nodes";
import { PublicError } from "./errors";
import type { Inputs } from "./settings";

export const evmRpcUrlOf = ({ evmRpcUrl }: Pick<Inputs, "evmRpcUrl">): string => {
  try {
    evmNodeUrlsOf({ EVM_RPC_URL: evmRpcUrl });
  } catch {
    throw new PublicError("Set evmRpcUrl in inputs.json to the Alchemy HTTPS URL of an EVM network the shop reads");
  }
  return evmRpcUrl;
};
