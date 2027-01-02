import { RpcError } from "starknet";

interface TransactionStatus {
  finality_status: string;
  execution_status?: string;
}

export async function gameSubmission(
  read: () => Promise<TransactionStatus>,
): Promise<"pending" | "failed" | "accepted"> {
  let seen = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      const { finality_status, execution_status } = await read();
      seen = true;
      if (finality_status === "REJECTED" || execution_status === "REJECTED") return "failed";
      if (finality_status === "ACCEPTED_ON_L2" || finality_status === "ACCEPTED_ON_L1")
        return execution_status === "REVERTED" ? "failed" : "accepted";
    } catch (error) {
      if (!(error instanceof RpcError && error.isType("TXN_HASH_NOT_FOUND"))) throw error;
    }
  }
  return seen ? "pending" : "failed";
}
