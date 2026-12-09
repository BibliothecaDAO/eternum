const SOLANA_MAINNET = "solana:mainnet";
const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export interface SolanaPayer {
  readonly address: string;
  signAndSendTransaction: (input: {
    transaction: Uint8Array;
    chain: typeof SOLANA_MAINNET;
  }) => Promise<{ readonly signature: Uint8Array }>;
}

export const encodeBase58 = (bytes: Uint8Array): string => {
  if (bytes.length === 0) return "";
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) + BigInt(byte);
  const chars: string[] = [];
  while (value > 0n) {
    chars.push(BASE58_ALPHABET[Number(value % 58n)]!);
    value /= 58n;
  }
  let leadingZeros = 0;
  for (const byte of bytes) {
    if (byte === 0) leadingZeros += 1;
    else break;
  }
  return "1".repeat(leadingZeros) + chars.reverse().join("");
};

const concatBytes = (parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
};

const encodeShortVec = (length: number): Uint8Array => {
  const out: number[] = [];
  let remaining = length;
  for (;;) {
    let elem = remaining & 0x7f;
    remaining >>= 7;
    if (remaining === 0) {
      out.push(elem);
      break;
    }
    elem |= 0x80;
    out.push(elem);
  }
  return Uint8Array.from(out);
};

const decodeShortVec = (bytes: Uint8Array): { value: number; length: number } => {
  let value = 0;
  for (let index = 0; index < 3; index += 1) {
    const byte = bytes[index];
    if (byte === undefined) break;
    value |= (byte & 0x7f) << (7 * index);
    if ((byte & 0x80) === 0) return { value, length: index + 1 };
  }
  throw new Error("Invalid Solana short vector");
};

export const signableSolanaTransaction = (serialized: Uint8Array): Uint8Array => {
  const slots = decodeShortVec(serialized);
  const message = serialized.subarray(slots.length + 64 * slots.value);
  const required = message[0];
  if (required === undefined || required === 0) throw new Error("Solana transaction names no signer");
  return concatBytes([encodeShortVec(required), new Uint8Array(64 * required), message]);
};

export const sendSolanaTransaction = async (payer: SolanaPayer, transaction: Uint8Array): Promise<string> => {
  const { signature } = await payer.signAndSendTransaction({ transaction, chain: SOLANA_MAINNET });
  if (signature.length === 0) throw new Error("Solana wallet did not return a signature");
  return encodeBase58(signature);
};
