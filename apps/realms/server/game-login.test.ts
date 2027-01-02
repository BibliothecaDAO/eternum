import { generateKeyPairSync, sign, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { ec, RpcError } from "starknet";
import { gameRpId, type GameChallenge } from "@realms-world/identity";
import { realmsAccountAddress, type DeviceChange } from "@realms-world/identity/account";
import { createTestD1 } from "../../../packages/value-ledger/test-support/d1";
import { revokeGameAccess } from "./game-access";
import type { IdentityEnv } from "./env";
import { operatorRelease as release } from "../../../packages/identity/src/game-release";
import { resumeGameDevices } from "./game-enrollment";
import { fixtureCose } from "./game-passkey-fixture";
import { gameSubmission } from "./game-submission";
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
    submissionStatus: vi.fn<(hash: string) => ReturnType<typeof gameSubmission>>().mockResolvedValue("accepted"),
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
  operator.submissionStatus.mockResolvedValueOnce("pending");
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

async function checkSubmission(read: Parameters<typeof gameSubmission>[0]) {
  vi.useFakeTimers();
  try {
    const status = gameSubmission(read);
    await vi.runAllTimersAsync();
    return await status;
  } finally {
    vi.useRealTimers();
  }
}

const missing = new RpcError({ code: 29, message: "Transaction hash not found" }, "starknet_getTransactionStatus", []);

it.each(["RECEIVED", "PRE_CONFIRMED"])(
  "retains a %s transaction across intermittent misses",
  async (finality_status) => {
    const read = vi.fn().mockResolvedValueOnce({ finality_status }).mockRejectedValue(missing);
    expect(await checkSubmission(read)).toBe("pending");
    expect(read).toHaveBeenCalledTimes(5);
  },
);

it.each(["REJECTED", "REVERTED", "TXN_HASH_NOT_FOUND"])(
  "retries a %s add and resumes a failed revoke",
  async (failure) => {
    const read = vi.fn(async () => {
      if (failure === "TXN_HASH_NOT_FOUND") throw missing;
      if (failure === "REVERTED") return { finality_status: "ACCEPTED_ON_L2", execution_status: failure };
      return { finality_status: failure };
    });
    const status = await checkSubmission(read);
    expect(status).toBe("failed");
    expect(read).toHaveBeenCalledTimes(failure === "TXN_HASH_NOT_FOUND" ? 5 : 1);
    const { DB, env, operator, submit, challenge, devices } = await setup();
    const job = () => DB.prepare("SELECT state,submission FROM game_devices").first();
    const interrupt = () => {
      operator.change.mockResolvedValueOnce("0x99");
      operator.submissionStatus.mockResolvedValueOnce("pending").mockResolvedValueOnce(status);
    };
    interrupt();
    expect((await submit((await challenge())())).status).toBe(503);
    expect(await job()).toEqual({ state: "adding", submission: "0x99" });
    operator.inspect = vi.fn(operator.inspect).mockRejectedValueOnce(new Error("offline"));
    await expect(resumeGameDevices(env)).rejects.toThrow("game_enrollment_pending");
    expect(await job()).toEqual({ state: "adding", submission: null });
    expect((await submit((await challenge())())).status).toBe(200);
    expect([...devices]).toEqual([key(1)]);
    await DB.batch(revokeGameAccess(DB, realmsId));
    interrupt();
    await expect(resumeGameDevices(env)).rejects.toThrow("game_enrollment_pending");
    expect(await job()).toEqual({ state: "removing", submission: "0x99" });
    await resumeGameDevices(env);
    await resumeGameDevices(env);
    expect(await job()).toEqual({ state: "revoked", submission: null });
    expect(devices.size).toBe(0);
    expect(operator.change.mock.calls.map(([, change]) => change.action)).toEqual(["ADD", "ADD", "REVOKE", "REVOKE"]);
  },
);

it.each(["active", "full"])("refreshes a prior %s device on the same account after a release change", async (state) => {
  const { DB, env, submit, challenge, operator, devices } = await setup();
  const previous = JSON.stringify({ ...release, rpId, revision: "old", target: "0x1" });
  await DB.prepare("INSERT INTO game_devices(id,realms_id,device,release,state) VALUES('prior',?,?,?,?)")
    .bind(realmsId, key(1), previous, state)
    .run();
  if (state === "active") {
    await operator.deploy();
    devices.add(key(1));
  }
  const response = await submit((await challenge())());
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ realmsId, account, target, chainId });
  await resumeGameDevices(env);
  expect(await DB.prepare("SELECT id,state,release FROM game_devices").first()).toEqual({
    id: "prior",
    state: "active",
    release: JSON.stringify({ ...release, rpId }),
  });
  expect(operator.change).toHaveBeenCalledTimes(state === "active" ? 0 : 1);
});

it.each(["chainId", "registryAddress", "accountClass"])("keeps a device bound to its original %s", async (pin) => {
  const { DB, submit, challenge, operator } = await setup();
  const previous = JSON.stringify({ ...release, rpId, [pin]: "0x1" });
  await DB.prepare("INSERT INTO game_devices(id,realms_id,device,release,state) VALUES('prior',?,?,?,'full')")
    .bind(realmsId, key(1), previous)
    .run();
  expect((await submit((await challenge())())).status).toBe(409);
  expect(await DB.prepare("SELECT state,release FROM game_devices").first()).toEqual({
    state: "full",
    release: previous,
  });
  expect(operator.change).not.toHaveBeenCalled();
});

it("retains the submitted hash when the operator is unavailable", async () => {
  const { DB, env, submit, challenge, operator } = await setup();
  operator.submissionStatus.mockRejectedValueOnce(new Error("offline"));
  expect((await submit((await challenge())())).status).toBe(503);
  expect(await DB.prepare("SELECT submission FROM game_devices").first()).toEqual({ submission: "0x100" });
  await resumeGameDevices(env);
  expect(operator.submissionStatus.mock.calls).toEqual([["0x100"], ["0x100"]]);
  expect(operator.change).toHaveBeenCalledTimes(1);
});

it("accepts a confirmed transaction after an initial miss", async () => {
  const read = vi
    .fn()
    .mockRejectedValueOnce(missing)
    .mockResolvedValue({ finality_status: "ACCEPTED_ON_L2", execution_status: "SUCCEEDED" });
  expect(await checkSubmission(read)).toBe("accepted");
  expect(read).toHaveBeenCalledTimes(2);
});

it.each(["accepted", "failed"] as const)(
  "resumes a pending add (%s) across releases without another sign-in",
  async (status) => {
    const { DB, env, submit, challenge, operator, devices } = await setup();
    if (status === "failed") operator.change.mockResolvedValueOnce("0x99");
    operator.submissionStatus.mockResolvedValueOnce("pending").mockResolvedValueOnce(status);
    expect((await submit((await challenge())())).status).toBe(503);
    await DB.prepare("UPDATE game_devices SET release=?")
      .bind(JSON.stringify({ ...release, rpId, revision: "old", target: "0x1" }))
      .run();
    await resumeGameDevices(env);
    await resumeGameDevices(env);
    expect(await DB.prepare("SELECT state,submission,release FROM game_devices").first()).toEqual({
      state: "active",
      submission: null,
      release: JSON.stringify({ ...release, rpId }),
    });
    expect([...devices]).toEqual([key(1)]);
    expect(operator.change).toHaveBeenCalledTimes(status === "accepted" ? 1 : 2);
  },
);
