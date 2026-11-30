import { createHash, createPrivateKey, sign } from "node:crypto";

import { PublicError } from "./errors";

const LIFETIME_SECONDS = 179 * 24 * 60 * 60;
const RENEW_BEFORE_SECONDS = 90 * 24 * 60 * 60;

export type AppleSignInInputs = {
  appleClientId?: string;
  appleTeamId?: string;
  appleKeyId?: string;
  applePrivateKey?: string;
};

interface AppleSignInKey {
  clientId: string;
  teamId: string;
  keyId: string;
  privateKey: string;
}

export interface SignedAppleSecret {
  secret: string;
  expiresAt: number;
  signedFor: string;
}

export const appleSignInKeyOf = (inputs: AppleSignInInputs): AppleSignInKey | null => {
  if (Object.hasOwn(inputs, "appleClientSecret"))
    throw new PublicError(
      "Apple's client secret is signed at each deploy: replace appleClientSecret in inputs.json with appleTeamId, appleKeyId and applePrivateKey",
    );
  const { appleClientId: clientId, appleTeamId: teamId, appleKeyId: keyId, applePrivateKey: privateKey } = inputs;
  if (clientId === undefined && teamId === undefined && keyId === undefined && privateKey === undefined) return null;
  if (!clientId?.trim() || !teamId?.trim() || !keyId?.trim() || !privateKey?.trim())
    throw new PublicError(
      "Set appleClientId, appleTeamId, appleKeyId and applePrivateKey in inputs.json, or none of them",
    );
  if (!isPrivateKeyText(privateKey))
    throw new PublicError("applePrivateKey in inputs.json is not the text of the Sign in with Apple .p8 key");
  return { clientId, teamId, keyId, privateKey };
};

const isPrivateKeyText = (text: string) => {
  try {
    createPrivateKey(text);
    return true;
  } catch {
    return false;
  }
};

const fingerprintOf = (key: AppleSignInKey) =>
  createHash("sha256")
    .update(JSON.stringify([key.clientId, key.teamId, key.keyId, key.privateKey]))
    .digest("hex");

export const appleSecretFor = (key: AppleSignInKey, signed: SignedAppleSecret | undefined, nowSeconds: number) =>
  signed !== undefined && signed.signedFor === fingerprintOf(key) && signed.expiresAt > nowSeconds ? signed : null;

export const needsNewAppleSecret = (key: AppleSignInKey, signed: SignedAppleSecret | undefined, nowSeconds: number) =>
  appleSecretFor(key, signed, nowSeconds + RENEW_BEFORE_SECONDS) === null;

export const signAppleSecret = (key: AppleSignInKey, nowSeconds: number): SignedAppleSecret => {
  const expiresAt = nowSeconds + LIFETIME_SECONDS;
  const header = { alg: "ES256", kid: key.keyId };
  const claims = {
    iss: key.teamId,
    iat: nowSeconds,
    exp: expiresAt,
    aud: "https://appleid.apple.com",
    sub: key.clientId,
  };
  const unsigned = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
  const signature = sign("sha256", Buffer.from(unsigned), {
    key: createPrivateKey(key.privateKey),
    dsaEncoding: "ieee-p1363",
  });
  return { secret: `${unsigned}.${base64url(signature)}`, expiresAt, signedFor: fingerprintOf(key) };
};

const base64url = (data: string | Uint8Array) => Buffer.from(data).toString("base64url");
