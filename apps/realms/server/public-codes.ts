import { PRINTED_CODE_ALPHABET, PRINTED_CODE_LENGTH } from "@realms-world/identity";

/** A new public code of that shape (a referral or a shared link), from the Worker's own randomness. */
export const newPublicCode = () =>
  [...crypto.getRandomValues(new Uint8Array(PRINTED_CODE_LENGTH))]
    .map((byte) => PRINTED_CODE_ALPHABET[byte % PRINTED_CODE_ALPHABET.length])
    .join("");

/** A code as printed, read case-blind; null for anything no flyer carries. */
export const readPublicCode = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const code = value.trim().toUpperCase();
  return code.length === PRINTED_CODE_LENGTH && [...code].every((letter) => PRINTED_CODE_ALPHABET.includes(letter))
    ? code
    : null;
};

export const SEAL_CODE_LABEL_PATTERN = /^[a-z0-9-]{1,40}$/;

export const formatSealCode = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

export const readSealCode = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const normalized = trimmed.includes("-")
    ? /^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/.test(trimmed)
      ? trimmed.replace("-", "")
      : null
    : trimmed;
  return normalized === null ? null : readPublicCode(normalized);
};

const encodeFortyBitCode = (signature: Uint8Array): string => {
  let bits = 0n;
  for (let index = 0; index < 5; index += 1) bits = (bits << 8n) | BigInt(signature[index]!);
  let code = "";
  for (let letter = 0; letter < PRINTED_CODE_LENGTH; letter += 1)
    code += PRINTED_CODE_ALPHABET[Number((bits >> BigInt(5 * letter)) & 31n)];
  return code;
};

const hmacKeyOf = (secret: string) =>
  crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);

export async function deriveSealCodes(label: string, count: number, secret: string): Promise<string[]> {
  const encoder = new TextEncoder();
  const key = await hmacKeyOf(secret);
  const codes = new Set<string>();
  for (let draw = 0; codes.size < count; draw += 1) {
    const signature = new Uint8Array(
      await crypto.subtle.sign("HMAC", key, encoder.encode(`seal-code-mint:v1:${label}:code:${draw}`)),
    );
    codes.add(encodeFortyBitCode(signature));
  }
  return [...codes];
}

const deriveRawGiftSealCode = async (secret: string, eventId: string): Promise<string> => {
  const key = await hmacKeyOf(secret);
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`gift-seal-code:v1:${eventId}`)),
  );
  return encodeFortyBitCode(signature);
};

export async function deriveGiftSealCode(secret: string, eventId: string): Promise<string> {
  return formatSealCode(await deriveRawGiftSealCode(secret, eventId));
}

export interface SealCodeHashes {
  keyed: string;
  legacy: string;
}

export const sealCodeHashes = async (code: string, hashKey: string): Promise<SealCodeHashes> => {
  const message = new TextEncoder().encode(`seal:${code}`);
  return {
    keyed: hexOf(await crypto.subtle.sign("HMAC", await hmacKeyOf(hashKey), message)),
    legacy: hexOf(await crypto.subtle.digest("SHA-256", message)),
  };
};

const hexOf = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
