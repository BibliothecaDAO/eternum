const SVIX_TOLERANCE_SECONDS = 300;

export async function hmacSha256(key: Uint8Array, message: string): Promise<Uint8Array> {
  const imported = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", imported, new TextEncoder().encode(message)));
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let index = 0; index < a.length; index++) diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return diff === 0;
}

export interface SvixHeaders {
  id: string | null;
  timestamp: string | null;
  signature: string | null;
}

export const svixHeadersOf = (headers: Headers): SvixHeaders => ({
  id: headers.get("svix-id"),
  timestamp: headers.get("svix-timestamp"),
  signature: headers.get("svix-signature"),
});

export async function isSvixSigned(secret: string, headers: SvixHeaders, body: string, now: number) {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;
  const sentAt = Number(timestamp);
  if (!Number.isSafeInteger(sentAt) || Math.abs(now - sentAt) > SVIX_TOLERANCE_SECONDS) return false;
  const key = Uint8Array.from(atob(secret.replace(/^whsec_/, "")), (char) => char.charCodeAt(0));
  const expected = btoa(String.fromCharCode(...(await hmacSha256(key, `${id}.${timestamp}.${body}`))));
  return signature.split(" ").some((entry) => entry.startsWith("v1,") && constantTimeEqual(entry.slice(3), expected));
}
