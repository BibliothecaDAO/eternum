import { PublicError } from "./errors";
import { addressBook, type Target } from "./settings";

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
      `Identity Worker is not advertising the Ethereum LORDS rail (chainId ${evmBook.chainId}) configured in contracts/common/addresses/${target.book}; check PRIVY_APP_ID`,
    );
  }
}
