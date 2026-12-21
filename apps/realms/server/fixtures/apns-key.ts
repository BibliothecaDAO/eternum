import type { ApnsCredentials } from "../apns-push";

export const apnsKey = async () => {
  const keys = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const der = Buffer.from((await crypto.subtle.exportKey("pkcs8", keys.privateKey)) as ArrayBuffer).toString("base64");
  const privateKey = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g)!.join("\n")}\n-----END PRIVATE KEY-----\n`;
  const keyId = crypto.randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase();
  const credentials: ApnsCredentials = { teamId: "TEAM000001", keyId, privateKey };
  return { credentials, publicKey: keys.publicKey };
};
