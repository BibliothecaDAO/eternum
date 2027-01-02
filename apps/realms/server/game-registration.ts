import { gameRpId, type GameRegistration, type GameRegistrationOptions, type GameAccess } from "@realms-world/identity";
import { passkeyPointX } from "@realms-world/identity/wallet";
import { verifyRegistrationResponse } from "@simplewebauthn/server";
import { cose, convertCOSEtoPKCS, decodeCredentialPublicKey } from "@simplewebauthn/server/helpers";
import { Buffer } from "node:buffer";
import { z } from "zod";
import { hasVerifiedSignIn, type IdentityAuth } from "./auth";
import type { IdentityEnv } from "./env";
import { FRESH_SIGN_IN_MS } from "./game-access";
import { reconcileDevice } from "./game-enrollment";
import { json, readBody } from "./http";
import { isSessionRefusal, signedInSession } from "./session";

export const randomToken = () => Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
export const bytes = z
  .string()
  .regex(/^[A-Za-z0-9_-]+$/)
  .refine((value) => Buffer.from(value, "base64url").toString("base64url") === value);
export const topLevel = bytes.refine((value) => {
  try {
    const data = JSON.parse(Buffer.from(value, "base64url").toString());
    return (data.crossOrigin === undefined || data.crossOrigin === false) && data.topOrigin === undefined;
  } catch {
    return false;
  }
});
const registration = z
  .object({
    id: bytes,
    credentialId: bytes,
    clientDataJSON: topLevel,
    attestationObject: bytes,
    resident: z.literal(true),
  })
  .strict();

export async function playGameAccess(request: Request, env: IdentityEnv, auth: IdentityAuth, path: string) {
  const session = await signedInSession(request, auth);
  if (isSessionRefusal(session)) return json({ error: session.error }, session.status);
  const rpId = gameRpId(env.BASE_URL);
  const owner = session.user.realmsId;
  if (!rpId || !(await hasVerifiedSignIn(env.DB, session.user.id))) return json({ error: "denied" }, 403);
  if (path === "/api/game/devices") return listDevices(env.DB, owner);
  const age = Date.now() - new Date(session.session.createdAt).getTime();
  if (!(age >= 0 && age < FRESH_SIGN_IN_MS)) return json({ error: "reauthenticate" }, 403);
  if (!(await env.PUBLIC_RATE_LIMIT.limit({ key: "registration:" + owner })).success)
    return json({ error: "too_many_requests" }, 429);
  if (path === "/api/game/registration/options") return issueOptions(env, owner, rpId);
  const body = await readBody(request, 32000)
    .then((value) => JSON.parse(value))
    .catch(() => null);
  if (path === "/api/game/devices/revoke") {
    const device = z.object({ deviceKey: z.string() }).strict().safeParse(body);
    if (!device.success) return json({ error: "malformed" }, 400);
    const job = await env.DB.prepare(
      "UPDATE game_devices SET state='removing' WHERE realms_id=? AND device=? AND state IN ('adding','active','removing') RETURNING id",
    )
      .bind(owner, device.data.deviceKey)
      .first<{ id: string }>();
    if (job) {
      try {
        await reconcileDevice(env, job.id);
      } catch {
        return json({ error: "unavailable" }, 503);
      }
    }
    return listDevices(env.DB, owner);
  }
  const parsed = registration.safeParse(body);
  if (!parsed.success) return json({ error: "malformed" }, 400);
  return finishRegistration(env, owner, rpId, parsed.data);
}

async function listDevices(db: D1Database, owner: string) {
  const enabled = await db
    .prepare("SELECT 1 FROM game_credentials WHERE realms_id=? AND pending_until IS NULL AND revoked=0")
    .bind(owner)
    .first();
  const devices = await db
    .prepare(
      "SELECT device FROM game_devices WHERE realms_id=? AND state IN ('adding','active','removing') ORDER BY rowid",
    )
    .bind(owner)
    .all<{ device: string }>();
  return json({ enabled: !!enabled, devices: devices.results.map((row) => row.device) } satisfies GameAccess);
}

async function issueOptions(env: IdentityEnv, owner: string, rpId: string) {
  const options: GameRegistrationOptions = {
    id: randomToken(),
    challenge: randomToken(),
    rpId,
    userHandle: randomToken(),
  };
  await env.DB.prepare(
    `INSERT INTO game_registrations(id,challenge,realms_id,origin,rp,handle,wallet,expires)
    VALUES(?,?,?,?,?,?,(SELECT address FROM default_wallets WHERE realms_id=?),?)`,
  )
    .bind(options.id, options.challenge, owner, env.BASE_URL, rpId, options.userHandle, owner, Date.now() + 120000)
    .run();
  return json(options);
}

async function finishRegistration(env: IdentityEnv, owner: string, rpId: string, input: GameRegistration) {
  const row = await env.DB.prepare(
    "SELECT challenge FROM game_registrations WHERE id=? AND realms_id=? AND origin=? AND rp=? AND expires>?",
  )
    .bind(input.id, owner, env.BASE_URL, rpId, Date.now())
    .first<{ challenge: string }>();
  if (!row) return json({ error: "expired" }, 410);
  const key = await verifiedKey(input, row.challenge, env.BASE_URL, rpId).catch(() => null);
  if (!key) return json({ error: "denied" }, 403);
  const [insert] = await env.DB.batch([
    env.DB.prepare(
      `INSERT OR IGNORE INTO game_credentials(rp,credential,realms_id,handle,cose,key_x,counter,pending_until)
      SELECT rp,?,realms_id,handle,?,?,?,CASE WHEN wallet IS NULL THEN ? END FROM game_registrations
      WHERE id=? AND expires>? AND wallet IS (SELECT address FROM default_wallets WHERE realms_id=game_registrations.realms_id)
      AND EXISTS(SELECT 1 FROM user WHERE realmsId=game_registrations.realms_id AND emailVerified=1)`,
    ).bind(input.credentialId, key.cose, key.x, key.counter, Date.now() + FRESH_SIGN_IN_MS, input.id, Date.now()),
    env.DB.prepare("DELETE FROM game_registrations WHERE id=?").bind(input.id),
  ]);
  return insert?.meta.changes === 1 ? json({ credentialId: input.credentialId }) : json({ error: "conflict" }, 409);
}

async function verifiedKey(
  input: GameRegistration,
  expectedChallenge: string,
  expectedOrigin: string,
  expectedRPID: string,
) {
  const result = await verifyRegistrationResponse({
    response: {
      id: input.credentialId,
      rawId: input.credentialId,
      type: "public-key",
      clientExtensionResults: {},
      response: { attestationObject: input.attestationObject, clientDataJSON: input.clientDataJSON },
    },
    expectedChallenge,
    expectedOrigin,
    expectedRPID,
    requireUserVerification: true,
    supportedAlgorithmIDs: [-7],
  });
  if (!result.verified) return null;
  const { id, publicKey, counter } = result.registrationInfo.credential;
  const key = decodeCredentialPublicKey(publicKey);
  if (
    id !== input.credentialId ||
    !cose.isCOSEPublicKeyEC2(key) ||
    key.get(cose.COSEKEYS.crv) !== cose.COSECRV.P256 ||
    key.get(cose.COSEKEYS.x)?.length !== 32 ||
    key.get(cose.COSEKEYS.y)?.length !== 32
  )
    return null;
  return {
    x: passkeyPointX(convertCOSEtoPKCS(publicKey)),
    cose: Buffer.from(publicKey).toString("base64url"),
    counter,
  };
}
