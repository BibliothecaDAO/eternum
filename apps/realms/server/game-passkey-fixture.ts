import type { GameRegistrationOptions, GameRegistration } from "@realms-world/identity";
import { isoCBOR } from "@simplewebauthn/server/helpers";
import { createHash } from "node:crypto";

export function fixtureCose(spki: string) {
  const point = Buffer.from(spki, "base64url").subarray(-64);
  return isoCBOR.encode(
    new Map<number, number | Uint8Array>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, point.subarray(0, 32)],
      [-3, point.subarray(32)],
    ]),
  );
}

export function attestation(
  options: GameRegistrationOptions,
  origin: string,
  key: { credentialId: string; publicKey: string },
): GameRegistration {
  const id = Buffer.from(key.credentialId, "base64url");
  const authData = Buffer.concat([
    createHash("sha256").update(options.rpId).digest(),
    Buffer.from([69]),
    Buffer.alloc(20),
    Buffer.from([0, id.length]),
    id,
    fixtureCose(key.publicKey),
  ]);
  const attestationObject = isoCBOR.encode(
    new Map<string, string | Uint8Array | Map<never, never>>([
      ["fmt", "none"],
      ["attStmt", new Map<never, never>()],
      ["authData", authData],
    ]),
  );
  return {
    id: options.id,
    credentialId: key.credentialId,
    clientDataJSON: Buffer.from(
      JSON.stringify({ type: "webauthn.create", challenge: options.challenge, origin, crossOrigin: false }),
    ).toString("base64url"),
    attestationObject: Buffer.from(attestationObject).toString("base64url"),
    resident: true,
  };
}
