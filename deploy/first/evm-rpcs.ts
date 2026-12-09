import { PublicError } from "./errors";
import { addressBook, type Inputs, type Target } from "./settings";

type EvmRpcInputs = Pick<Inputs, "evmRpcUrl" | "baseRpcUrl">;

function parseHttpsUrl(label: string, value: string): string {
  if (!value || value !== value.trim()) throw new PublicError(`Set ${label} to an HTTPS URL`);
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new PublicError(`Set ${label} to an HTTPS URL`);
  }
  if (parsed.protocol !== "https:") throw new PublicError(`Set ${label} to an HTTPS URL`);
  return value;
}

export function validateEvmRpcInputs(inputs: EvmRpcInputs): void {
  if (inputs.evmRpcUrl !== undefined) parseHttpsUrl("evmRpcUrl in inputs.json", inputs.evmRpcUrl);
  if (inputs.baseRpcUrl !== undefined) parseHttpsUrl("baseRpcUrl in inputs.json", inputs.baseRpcUrl);
}

export function partnerCheckSecrets(inputs: EvmRpcInputs): { BASE_RPC_URL?: string } {
  validateEvmRpcInputs(inputs);
  return inputs.baseRpcUrl === undefined ? {} : { BASE_RPC_URL: inputs.baseRpcUrl };
}

export function paymentRailSecrets(
  target: Target,
  inputs: EvmRpcInputs,
  book: Record<string, unknown> = addressBook(target),
): { EVM_RPC_URL?: string } {
  validateEvmRpcInputs(inputs);
  if (book.evm === undefined || book.evm === null) return {};
  if (inputs.evmRpcUrl === undefined) {
    throw new PublicError(
      `contracts/common/addresses/${target.book} configures the Ethereum LORDS rail, but EVM_RPC_URL is missing; set evmRpcUrl in inputs.json`,
    );
  }
  return { EVM_RPC_URL: inputs.evmRpcUrl };
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function verifyAdvertisedPaymentMethods(
  target: Target,
  body: unknown,
  book: Record<string, unknown> = addressBook(target),
): void {
  const response = recordOf(body);
  if (response?.starknet !== true) {
    throw new PublicError("Identity Worker payment methods check failed: starknet rail is not enabled");
  }
  if (book.evm === undefined || book.evm === null) return;
  const evmBook = recordOf(book.evm);
  if (!evmBook || typeof evmBook.chainId !== "number") {
    throw new PublicError(`contracts/common/addresses/${target.book} has an invalid evm payment configuration`);
  }
  if (recordOf(response.evm)?.chainId !== evmBook.chainId) {
    throw new PublicError(
      `Identity Worker is not advertising the Ethereum LORDS rail (chainId ${evmBook.chainId}) configured in contracts/common/addresses/${target.book}; check EVM_RPC_URL`,
    );
  }
}
