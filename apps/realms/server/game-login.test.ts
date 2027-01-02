import { generateKeyPairSync, sign, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { ec } from "starknet";
import { gameRpId, type GameChallenge } from "@realms-world/identity";
import { realmsAccountAddress, type DeviceChange } from "@realms-world/identity/account";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { revokeGameAccess } from "./game-access";
import type { IdentityEnv } from "./env";
import { operatorRelease as release, resumeGameDevices } from "./game-enrollment";
import { fixtureCose } from "./game-passkey-fixture";
import { gameLogin } from "./game-login";

const { gameSlug, registryAddress, origin, accountClass, target, chainId } = release;
const BASE_URL = "https://play.dev-realms.party";
const rpId = gameRpId(BASE_URL)!;
const realmsId = "0x123";
const account = realmsAccountAddress(realmsId, accountClass, registryAddress);
const credentialId = "AQID";
const userHandle = "BAUG";
const key = (n: number) => ec.starkCurve.getStarkKey("0x" + n.toString(16));
const digest = (data: string | Buffer) => createHash("sha256").update(data).digest();

async function setup() {
  const DB = createTestD1();
  const schema = readFileSync(new URL("../migrations/0100_game_login.sql", import.meta.url), "utf8");
  const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const cose = fixtureCose(Buffer.from(pair.publicKey.export({ format: "der", type: "spki" })).toString("base64url"));
  await DB.batch([
    ...schema
      .split(";")
      .filter((value) => value.trim())
      .map((sql) => DB.prepare(sql)),
    DB.prepare("CREATE TABLE user(realmsId TEXT UNIQUE,emailVerified INTEGER)"),
    DB.prepare(readFileSync(new URL("../migrations/0004_revoked_devices.sql", import.meta.url), "utf8")),
    DB.prepare("INSERT INTO user VALUES(?,1)").bind(realmsId),
    DB.prepare("INSERT INTO game_credentials VALUES(?,?,?,?,?,'0x1',0,NULL,0)").bind(
      rpId,
      credentialId,
      realmsId,
      userHandle,
      Buffer.from(cose).toString("base64url"),
    ),
  ]);
  let counter = 0;
  let deployed = false;
  const devices = new Set<string>();
  const change = vi.fn(async (owner: string, change: DeviceChange) => {
    expect(owner).toBe(realmsId);
    expect(change.account).toBe(account);
    expect(change.chainId).toBe(chainId);
    expect(change.counter).toBe(++counter);
    if (change.action === "ADD") devices.add(change.deviceKey);
    else devices.delete(change.deviceKey);
    return "0x100";
  });
  const operator = {
    inspect: async (_: string, device: string) =>
      deployed ? { active: devices.has(device), counter, count: devices.size } : null,
    deploy: async () => {
      deployed = true;
    },
    change,
    settled: vi.fn(async () => true),
  };
  const env = {
    BASE_URL,
    ENVIRONMENT: "staging",
    DB,
    GAME_OPERATOR: operator,
    PUBLIC_RATE_LIMIT: { limit: async () => ({ success: true }) },
  } as unknown as IdentityEnv;
  const post = (path: string, body: unknown) =>
    gameLogin(
      new Request(BASE_URL + path, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      env,
      path,
    );
  const challenge = async (n = 1) => {
    const tuple = { gameSlug, registryAddress, deviceKey: key(n) };
    const response = await post("/api/challenge", tuple);
    expect(response.status).toBe(200);
    const options = (await response.json()) as GameChallenge;
    expect(options).toEqual({
      id: expect.stringMatching(/^[\w-]{43}$/),
      challenge: expect.stringMatching(/^[\w-]{43}$/),
      rpId,
    });
    expect(options.id).not.toBe(options.challenge);
    return (site = origin, rp = rpId as string, flags = 5, crossOrigin = false) => {
      const auth = Buffer.concat([digest(rp), Buffer.from([flags, 0, 0, 0, 0])]);
      const client = Buffer.from(
        JSON.stringify({ type: "webauthn.get", challenge: options.challenge, origin: site, crossOrigin }),
      );
      const signature = sign("sha256", Buffer.concat([auth, digest(client)]), pair.privateKey);
      return {
        ...tuple,
        id: options.id,
        userHandle,
        credentialId,
        authenticatorData: auth.toString("base64url"),
        clientDataJSON: client.toString("base64url"),
        signature: Buffer.from(signature).toString("base64url"),
      };
    };
  };
  return {
    DB,
    env,
    operator,
    challenge,
    devices,
    post,
    submit: (body: unknown) => post("/api/device", body),
    advance: () => ++counter,
  };
}

it("binds signed bytes to one challenge, release, owner and device under racing claims", async () => {
  const { challenge, submit, operator, post } = await setup();
  for (const deviceKey of ["0x0", "0x01", "0xF", "0xz", "0x" + "f".repeat(63)])
    expect((await post("/api/challenge", { deviceKey, registryAddress, gameSlug })).status).toBe(400);
  const assertion = await challenge();
  const body = assertion();
  for (const invalid of [
    assertion(BASE_URL),
    assertion(origin, "realms.party"),
    assertion(origin, rpId, 1),
    assertion(origin, rpId, 4),
    { ...body, userHandle: "BQYG" },
    { ...body, credentialId: "AQIE" },
    { ...body, deviceKey: key(2) },
    { ...body, signature: "AQID" },
  ]) {
    expect((await submit(invalid)).status).toBe(403);
  }
  expect((await submit(assertion(origin, rpId, 5, true))).status).toBe(400);
  expect(operator.change).not.toHaveBeenCalled();
  const responses = await Promise.all([submit(body), submit(body)]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  expect(await responses.find((r) => r.ok)!.json()).toEqual({ realmsId, account, target, chainId });
  expect(operator.change).toHaveBeenCalledTimes(1);
});

it("never authorizes a key from the account revocation history", async () => {
  const { DB, operator, challenge, submit } = await setup();
  const body = (await challenge())();
  await DB.prepare("INSERT INTO revoked_devices VALUES(?,?,?)").bind(realmsId, body.deviceKey, Date.now()).run();
  expect((await submit(body)).status).toBe(403);
  expect(operator.change).not.toHaveBeenCalled();
});

it("refuses stale releases and expired challenges", async () => {
  const { DB, challenge, submit } = await setup();
  const body = (await challenge())();
  await DB.prepare("UPDATE game_challenges SET release='stale'").run();
  expect((await submit(body)).status).toBe(403);
  await DB.prepare("UPDATE game_challenges SET expires=0").run();
  expect((await submit(body)).status).toBe(410);
});

it("reconciles an interrupted receipt before retrying and revokes after recovery", async () => {
  const { DB, env, operator, devices, submit, challenge } = await setup();
  operator.settled.mockResolvedValueOnce(false);
  expect((await submit((await challenge())())).status).toBe(503);
  await resumeGameDevices(env);
  expect((await submit((await challenge())())).status).toBe(200);
  expect(operator.change).toHaveBeenCalledTimes(1);
  await DB.batch(revokeGameAccess(DB, realmsId));
  expect((await submit((await challenge())())).status).toBe(403);
  await resumeGameDevices(env);
  expect(devices.size).toBe(0);
  expect(operator.change.mock.lastCall?.[1].action).toBe("REVOKE");
});

it("rereads a contended counter and refuses the ninth device without eviction", async () => {
  const { env, advance, submit, challenge, operator, devices } = await setup();
  operator.change.mockImplementationOnce(async () => {
    advance();
    throw new Error("counter changed");
  });
  expect((await submit((await challenge())())).status).toBe(503);
  await resumeGameDevices(env);
  expect(operator.change.mock.lastCall?.[1].counter).toBe(2);
  for (let n = 2; n <= 8; n++) expect((await submit((await challenge(n))())).status).toBe(200);
  expect((await submit((await challenge(9))())).status).toBe(409);
  expect([...devices]).toEqual(Array.from({ length: 8 }, (_, i) => key(i + 1)));
});
