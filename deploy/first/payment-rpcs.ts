import { PublicError } from "./errors";
import { addressBook, type Inputs, type Target } from "./settings";

type PaymentRail = "evm" | "solana";

const PAYMENT_RAIL_RPCS = [
  { rail: "evm", inputKey: "evmRpcUrl", secretName: "EVM_RPC_URL" },
  { rail: "solana", inputKey: "solanaRpcUrl", secretName: "SOLANA_RPC_URL" },
] as const satisfies readonly {
  rail: PaymentRail;
  inputKey: keyof Pick<Inputs, "evmRpcUrl" | "solanaRpcUrl">;
  secretName: "EVM_RPC_URL" | "SOLANA_RPC_URL";
}[];

type PaymentRailSecretName = (typeof PAYMENT_RAIL_RPCS)[number]["secretName"];

type PaymentRpcInputs = Pick<Inputs, "evmRpcUrl" | "solanaRpcUrl">;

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

export function validatePaymentRpcInputs(inputs: PaymentRpcInputs): void {
  for (const { inputKey } of PAYMENT_RAIL_RPCS) {
    const value = inputs[inputKey];
    if (value !== undefined) parseHttpsUrl(`${inputKey} in inputs.json`, value);
  }
}

export function paymentRailSecrets(
  target: Target,
  inputs: PaymentRpcInputs,
  book: Record<string, unknown> = addressBook(target),
): Partial<Record<PaymentRailSecretName, string>> {
  validatePaymentRpcInputs(inputs);
  const defaults: Partial<Record<PaymentRail, string>> = target.paymentRpcs;
  const resolved: Partial<Record<PaymentRailSecretName, string>> = {};
  for (const { rail, inputKey, secretName } of PAYMENT_RAIL_RPCS) {
    if (book[rail] === undefined || book[rail] === null) continue;
    const override = inputs[inputKey];
    const fallback = defaults[rail];
    const url = override ?? fallback;
    if (url === undefined) {
      throw new PublicError(
        `contracts/common/addresses/${target.book} configures payment rail "${rail}", but ${secretName} is missing; set ${inputKey} in inputs.json`,
      );
    }
    resolved[secretName] = parseHttpsUrl(
      override !== undefined ? `${inputKey} in inputs.json` : `paymentRpcs.${rail} in deploy/first/environments.json`,
      url,
    );
  }
  return resolved;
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
  if (book.evm !== undefined && book.evm !== null) {
    const evmBook = recordOf(book.evm);
    if (!evmBook || typeof evmBook.chainId !== "number") {
      throw new PublicError(`contracts/common/addresses/${target.book} has an invalid evm payment configuration`);
    }
    const advertised = recordOf(response.evm);
    if (advertised?.chainId !== evmBook.chainId) {
      throw new PublicError(
        `Identity Worker is not advertising EVM payment rail (chainId ${evmBook.chainId}) configured in contracts/common/addresses/${target.book}; check EVM_RPC_URL`,
      );
    }
  }
  if (book.solana !== undefined && book.solana !== null) {
    const solanaBook = recordOf(book.solana);
    if (!solanaBook || typeof solanaBook.cluster !== "string") {
      throw new PublicError(`contracts/common/addresses/${target.book} has an invalid solana payment configuration`);
    }
    const advertised = recordOf(response.solana);
    if (advertised?.cluster !== solanaBook.cluster) {
      throw new PublicError(
        `Identity Worker is not advertising Solana payment rail (${solanaBook.cluster}) configured in contracts/common/addresses/${target.book}; check SOLANA_RPC_URL`,
      );
    }
  }
}
