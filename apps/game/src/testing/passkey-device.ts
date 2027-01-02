import { createHash, generateKeyPairSync, sign } from "node:crypto";

import { vi } from "vitest";

const AUTHENTICATED = 0x05;
const NO_COUNTER = [0, 0, 0, 0];

const base64Url = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64url");
const bytesOf = (source: BufferSource): Uint8Array =>
  source instanceof ArrayBuffer
    ? new Uint8Array(source)
    : new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
const bufferOf = (bytes: Uint8Array): ArrayBuffer => new Uint8Array(bytes).buffer;
const sha256 = (bytes: Uint8Array | string): Uint8Array => createHash("sha256").update(bytes).digest();

const newKey = () => {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const spki = publicKey.export({ type: "spki", format: "der" });
  return { privateKey, spki, x: `0x${spki.subarray(-64, -32).toString("hex")}` };
};

export const giveTestPageAPasskeyDevice = () => {
  const keys = new Map<string, ReturnType<typeof newKey>>();
  let made = 0;
  const hold = (credentialId: string) => {
    const key = newKey();
    keys.set(credentialId, key);
    return { credentialId, publicKeyX: key.x, publicKey: base64Url(key.spki) };
  };
  const create = vi.fn(async ({ publicKey }: { publicKey: PublicKeyCredentialCreationOptions }) => {
    if (publicKey.excludeCredentials?.some(({ id }) => keys.has(base64Url(bytesOf(id)))))
      throw new DOMException("the device holds this passkey", "InvalidStateError");
    const id = new TextEncoder().encode(`passkey-${(made += 1)}`);
    hold(base64Url(id));
    const { spki } = keys.get(base64Url(id))!;
    return {
      rawId: bufferOf(id),
      getClientExtensionResults: () => ({ credProps: { rk: true } }),
      response: {
        getPublicKey: () => bufferOf(spki),
        clientDataJSON: bufferOf(bytesOf(publicKey.challenge)),
        attestationObject: bufferOf(spki),
      },
    };
  });
  const get = vi.fn(async ({ publicKey }: { publicKey: PublicKeyCredentialRequestOptions }) => {
    const key = keys.get(base64Url(bytesOf(publicKey.allowCredentials![0]!.id)));
    if (!key) throw new DOMException("no such passkey", "NotAllowedError");
    const authenticatorData = new Uint8Array([...sha256(publicKey.rpId!), AUTHENTICATED, ...NO_COUNTER]);
    const clientDataJSON = new TextEncoder().encode(
      JSON.stringify({
        type: "webauthn.get",
        challenge: base64Url(bytesOf(publicKey.challenge)),
        origin: window.location.origin,
        crossOrigin: false,
      }),
    );
    const signature = sign("sha256", Buffer.concat([authenticatorData, sha256(clientDataJSON)]), key.privateKey);
    return {
      response: {
        authenticatorData: bufferOf(authenticatorData),
        clientDataJSON: bufferOf(clientDataJSON),
        signature: bufferOf(signature),
      },
    };
  });
  vi.stubGlobal("PublicKeyCredential", class {});
  Object.defineProperty(navigator, "credentials", { configurable: true, value: { create, get } });
  return { hold, create, get };
};
