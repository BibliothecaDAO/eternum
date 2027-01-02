import type { GameChallenge, GameChallengeRequest, GameDeviceRequest } from "@realms-world/identity";
import { verifyAuthenticationResponse } from "@simplewebauthn/server";
import { Buffer } from "node:buffer";
import { ec } from "starknet";
import { z } from "zod";
import { clientNetworkOf } from "./client-network";
import type { IdentityEnv } from "./env";
import { accountPins, DeviceLimit, gameRelease, reconcileDevice, RevokedDevice } from "./game-enrollment";
import { bytes, randomToken, topLevel } from "./game-registration";
import { json, readBody } from "./http";

const felt = z
  .string()
  .regex(/^0x[1-9a-f][0-9a-f]{0,62}$/)
  .refine((value) => /^0x[0-9a-f]+$/.test(value) && BigInt(value) < ec.starkCurve.CURVE.p);
const deviceKey = felt.refine((value) => {
  try {
    ec.starkCurve.ProjectivePoint.fromHex("02" + value.slice(2).padStart(64, "0")).assertValidity();
    return true;
  } catch {
    return false;
  }
});
const challenge = z.object({ gameSlug: z.string(), deviceKey, registryAddress: felt }).strict();
const assertion = challenge
  .extend({
    id: bytes,
    credentialId: bytes,
    authenticatorData: bytes,
    clientDataJSON: topLevel,
    signature: bytes,
    userHandle: bytes,
  })
  .strict();
type Release = NonNullable<ReturnType<typeof gameRelease>>;
const denied = () => json({ error: "denied" }, 403);
const malformed = () => json({ error: "malformed" }, 400);
const expired = () => json({ error: "expired" }, 410);
const consumed = () => json({ error: "consumed" }, 409);

export async function gameLogin(request: Request, env: IdentityEnv, path: string) {
  const release = gameRelease(env);
  const headers = new Headers({
    "cache-control": "no-store",
    vary: "Origin, Access-Control-Request-Method, Access-Control-Request-Headers",
  });
  if (!release || request.headers.get("origin") !== release.origin) return new Response(null, { status: 403, headers });
  headers.set("access-control-allow-origin", release.origin);
  if (request.method === "OPTIONS") {
    if (
      request.headers.get("access-control-request-method") !== "POST" ||
      request.headers.get("access-control-request-headers")?.trim().toLowerCase() !== "content-type"
    )
      return new Response(null, { status: 403, headers });
    headers.set("access-control-allow-methods", "POST");
    headers.set("access-control-allow-headers", "Content-Type");
    return new Response(null, { status: 204, headers });
  }
  const response = await post(request, env, path, release).catch((error) => {
    if (error instanceof DeviceLimit) return json({ error: "device_limit" }, 409);
    if (error instanceof RevokedDevice) return denied();
    return json({ error: "unavailable" }, 503);
  });
  headers.forEach((value, key) => response.headers.set(key, value));
  return response;
}

const matchesRelease = (input: GameChallengeRequest, release: Release) =>
  input.gameSlug === release.gameSlug && input.registryAddress === release.registryAddress;

async function post(request: Request, env: IdentityEnv, path: string, release: Release) {
  if (request.method !== "POST" || request.headers.has("cookie") || request.headers.has("authorization"))
    return denied();
  if (!(await env.PUBLIC_RATE_LIMIT.limit({ key: path + ":" + clientNetworkOf(request) })).success)
    return json({ error: "too_many_requests" }, 429);
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) return malformed();
  const body = await readBody(request, 16000)
    .then((value) => JSON.parse(value))
    .catch(() => null);
  if (path === "/api/device") {
    const parsed = assertion.safeParse(body);
    if (!parsed.success) return malformed();
    if (!matchesRelease(parsed.data, release)) return denied();
    return authenticate(env, release, parsed.data);
  }
  const parsed = challenge.safeParse(body);
  if (!parsed.success) return malformed();
  const input = parsed.data;
  if (!matchesRelease(input, release)) return denied();

  const result: GameChallenge = { id: randomToken(), challenge: randomToken(), rpId: release.rpId };
  await env.DB.prepare("INSERT INTO game_challenges(id,challenge,release,device,expires) VALUES(?,?,?,?,?)")
    .bind(result.id, result.challenge, JSON.stringify(release), input.deviceKey, Date.now() + 120000)
    .run();
  return json(result);
}

interface Credential {
  realms_id: string;
  cose: string;
  counter: number;
}
async function authenticate(env: IdentityEnv, release: Release, input: GameDeviceRequest) {
  const db = env.DB;
  const row = await db
    .prepare("SELECT challenge,expires,claim,release,device FROM game_challenges WHERE id=?")
    .bind(input.id)
    .first<{ challenge: string; expires: number; claim: string | null; release: string; device: string }>();
  if (!row || row.expires <= Date.now()) return expired();
  if (row.claim) return consumed();
  if (row.release !== JSON.stringify(release) || row.device !== input.deviceKey) return denied();
  const credential = await db
    .prepare(
      `SELECT realms_id,cose,counter FROM game_credentials JOIN user ON realmsId=realms_id
    WHERE rp=? AND credential=? AND handle=? AND revoked=0 AND pending_until IS NULL AND emailVerified=1`,
    )
    .bind(release.rpId, input.credentialId, input.userHandle)
    .first<Credential>();
  if (!credential) return denied();
  const result = await verifyAuthenticationResponse({
    response: {
      id: input.credentialId,
      rawId: input.credentialId,
      type: "public-key",
      clientExtensionResults: {},
      response: {
        authenticatorData: input.authenticatorData,
        clientDataJSON: input.clientDataJSON,
        signature: input.signature,
        userHandle: input.userHandle,
      },
    },
    expectedChallenge: row.challenge,
    expectedOrigin: release.origin,
    expectedRPID: release.rpId,
    requireUserVerification: true,
    credential: {
      id: input.credentialId,
      counter: credential.counter,
      publicKey: Uint8Array.from(Buffer.from(credential.cose, "base64url")),
    },
  }).catch(() => null);
  if (!result?.verified) return denied();
  const id = await claimDevice(db, input, credential, result.authenticationInfo.newCounter);
  if (!id) return consumed();
  const login = await reconcileDevice(env, id);
  return login ? json(login) : denied();
}

const sameAccount = accountPins
  .map((pin) => `json_extract(game_devices.release,'$.${pin}')=json_extract(excluded.release,'$.${pin}')`)
  .join(" AND ");

async function claimDevice(db: D1Database, input: GameDeviceRequest, credential: Credential, counter: number) {
  const token = randomToken();
  const owner = credential.realms_id;
  const [claim, , job] = await db.batch<{ id: string }>([
    db
      .prepare(
        `UPDATE game_challenges SET claim=? WHERE id=? AND claim IS NULL AND expires>?
      AND EXISTS(SELECT 1 FROM game_credentials JOIN user ON realmsId=realms_id WHERE handle=? AND counter=?
        AND revoked=0 AND pending_until IS NULL AND emailVerified=1)`,
      )
      .bind(token, input.id, Date.now(), input.userHandle, credential.counter),
    db
      .prepare(
        `UPDATE game_credentials SET counter=? WHERE handle=? AND EXISTS(SELECT 1 FROM game_challenges WHERE id=? AND claim=?)`,
      )
      .bind(counter, input.userHandle, input.id, token),
    db
      .prepare(
        `INSERT INTO game_devices(id,realms_id,device,release,state)
      SELECT id,?,device,release,'adding' FROM game_challenges WHERE id=? AND claim=?
      ON CONFLICT(realms_id,device) DO UPDATE SET release=excluded.release,
        state=CASE WHEN state='full' THEN 'adding' ELSE state END
      WHERE ${sameAccount} RETURNING id`,
      )
      .bind(owner, input.id, token),
  ]);
  return claim?.meta.changes === 1 ? job?.results[0]?.id : undefined;
}
