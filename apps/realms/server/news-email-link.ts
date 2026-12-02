export const NEWS_EMAIL_OPT_OUT_PATH = "/api/email/opt-out";

export const newsEmailOptOutLink = async (baseUrl: string, secret: string, realmsId: string): Promise<string> => {
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(secret), message(realmsId)));
  const link = new URL(NEWS_EMAIL_OPT_OUT_PATH, baseUrl);
  link.searchParams.set("u", realmsId);
  link.searchParams.set("t", base64url(signature));
  return link.toString();
};

const message = (realmsId: string) => new TextEncoder().encode(`news-email-opt-out:${realmsId}`);

const signingKey = (secret: string) =>
  crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);

export const isSigned = async (secret: string, realmsId: string, token: string): Promise<boolean> => {
  const signature = fromBase64url(token);
  if (!realmsId || !signature) return false;
  return crypto.subtle.verify("HMAC", await signingKey(secret), signature, message(realmsId));
};

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

const fromBase64url = (token: string): Uint8Array<ArrayBuffer> | null => {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return Uint8Array.from(atob(token.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
};
