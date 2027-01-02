import { gameRpId, type GameLogin } from "@realms-world/identity";
import { realmsAccountAddress, type DeviceChange } from "@realms-world/identity/account";
import type { gameSubmission } from "./game-submission";
import type { IdentityEnv } from "./env";

export const operatorRelease = {
  origin: "https://zkube.dev-realms.party",
  gameSlug: "zkube",
  revision: "c26432f01a68b307387d1053615eda4d0c89a386",
  chainId: "0x5245414c4d535f4445565f32",
  registryAddress: "0x327aafc20f3e2a55d47eb2091d4032d6960b15db8623f9ad9d4d74cdf08fa77",
  accountClass: "0xebf6d52c727213931782c0c7c1501fd4bed74a0256911aa5e40866439e1054",
  target: "0x192a35f9e27cfd69ea9439f4addff1f53e0f8751fd8a467b148f285b7ea113",
  rpc: "https://rpc.dev-realms.party/rpc/v0_10_2",
  guardian: "0x6f098dea42fbc88a91f31f1b6f844b452cf27ca1a85ccc1254a2a6af6f7a681",
};

export const gameRelease = (env: IdentityEnv) => {
  const rpId = gameRpId(env.BASE_URL);
  return env.ENVIRONMENT === "staging" && rpId === "dev-realms.party" ? { ...operatorRelease, rpId } : null;
};

interface DeviceState {
  active: boolean;
  count: number;
  counter: number;
}
export interface GameOperator {
  inspect(owner: string, device: string): Promise<DeviceState | null>;
  deploy(owner: string): Promise<void>;
  change(owner: string, change: DeviceChange): Promise<string>;
  submissionStatus(hash: string): ReturnType<typeof gameSubmission>;
}
interface Job {
  id: string;
  realms_id: string;
  device: string;
  release: string;
  state: "adding" | "active" | "removing" | "revoked" | "full";
  submission: string | null;
  approval: number | null;
}
export class DeviceLimit extends Error {}
export class RevokedDevice extends Error {}

export async function reconcileDevice(env: IdentityEnv, id: string): Promise<GameLogin | null> {
  const release = gameRelease(env);
  if (!release || !env.GAME_OPERATOR) throw new Error("game_unavailable");
  const activeRelease = JSON.stringify(release);
  const db = env.DB;
  const token = crypto.randomUUID();
  const lock = await db
    .prepare(
      `INSERT INTO game_locks(realms_id,token,expires)
    SELECT realms_id,?,? FROM game_devices WHERE id=?
    ON CONFLICT(realms_id) DO UPDATE SET token=excluded.token,expires=excluded.expires WHERE expires<? RETURNING realms_id`,
    )
    .bind(token, Date.now() + 120000, id, Date.now())
    .first();
  if (!lock) throw new Error("account_busy");
  try {
    const job = await db
      .prepare(
        `UPDATE game_devices SET attempted=?1,
        release=CASE WHEN ${matchesDeviceRelease("?2")} THEN ?2 ELSE release END,
        state=CASE
        WHEN state IN ('adding','active') AND EXISTS(SELECT 1 FROM revoked_devices WHERE realmsId=game_devices.realms_id AND deviceKey=game_devices.device)
        THEN 'removing' ELSE state END WHERE id=?3 RETURNING *`,
      )
      .bind(Date.now(), activeRelease, id)
      .first<Job>();
    if (!job || job.release !== activeRelease) throw new Error("game_unavailable");
    const { chainId, target, accountClass, registryAddress } = release;
    const realmsId = job.realms_id;
    const login = { realmsId, chainId, target, account: realmsAccountAddress(realmsId, accountClass, registryAddress) };
    await applyDevice(db, env.GAME_OPERATOR, job, token, login);
    return job.state === "removing" ? null : login;
  } finally {
    await db.prepare("DELETE FROM game_locks WHERE token=?").bind(token).run();
  }
}

const accountPins = [
  "chainId",
  "registryAddress",
  "accountClass",
] as const satisfies readonly (keyof typeof operatorRelease)[];

export function matchesDeviceRelease(release: "excluded.release" | "?2") {
  return accountPins
    .map((pin) => `json_extract(game_devices.release,'$.${pin}')=json_extract(${release},'$.${pin}')`)
    .join(" AND ");
}

async function applyDevice(db: D1Database, operator: GameOperator, job: Job, token: string, login: GameLogin) {
  const { realmsId, account, chainId } = login;
  const removing = job.state === "removing";
  if (job.state === "revoked") throw new RevokedDevice();
  const save = async (state: Job["state"], submission: string | null, approval: number | null) => {
    const result = await db
      .prepare(
        `UPDATE game_devices SET state=?,submission=?,approval=? WHERE id=? AND state=?
      AND EXISTS(SELECT 1 FROM game_locks WHERE token=? AND expires>?)
      AND (state='removing' OR NOT EXISTS(SELECT 1 FROM revoked_devices WHERE realmsId=game_devices.realms_id AND deviceKey=game_devices.device))`,
      )
      .bind(state, submission, approval, job.id, job.state, token, Date.now())
      .run();
    if (result.meta.changes !== 1) throw new RevokedDevice();
  };
  const settle = async (hash: string, approval: number | null) => {
    const status = await operator.submissionStatus(hash);
    if (status === "pending") throw new Error("pending");
    if (status === "failed") await save(job.state, null, approval);
  };
  if (job.submission) await settle(job.submission, job.approval);
  const inspect = () => operator.inspect(realmsId, job.device);
  let current = await inspect();
  if (!current && !removing && job.state !== "active") {
    await operator.deploy(realmsId);
    current = await inspect();
  }
  if (!current && removing && !job.approval) return save("revoked", null, null);
  if (!current) throw new Error("account_unavailable");
  if (job.state === "active" && !current.active) {
    await save("revoked", null, null);
    throw new RevokedDevice();
  }
  if (!removing && current.active) return save("active", null, null);
  if (removing && !current.active && current.counter >= (job.approval ?? 0)) return save("revoked", null, null);
  if (!removing && current.count >= 8) {
    await save("full", null, null);
    throw new DeviceLimit();
  }
  const counter = current.counter + 1;
  await save(job.state, null, counter);
  const hash = await operator.change(realmsId, {
    chainId,
    account,
    deviceKey: job.device,
    counter,
    action: removing ? "REVOKE" : "ADD",
  });
  await save(job.state, hash, counter);
  await settle(hash, counter);
  const confirmed = await inspect();
  if (!confirmed || confirmed.counter < counter || confirmed.active === removing)
    throw new Error("device_change_unconfirmed");
  await save(removing ? "revoked" : "active", null, null);
}

export async function resumeGameDevices(env: IdentityEnv) {
  const db = env.DB;
  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM game_locks WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM game_challenges WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM game_registrations WHERE expires<=?").bind(now),
    db.prepare("DELETE FROM game_credentials WHERE pending_until<=?").bind(now),
  ]);
  const jobs = await db
    .prepare("SELECT id FROM game_devices WHERE state IN ('adding','removing') ORDER BY attempted LIMIT 10")
    .all<{ id: string }>();
  let failed = false;
  for (const job of jobs.results) {
    try {
      await reconcileDevice(env, job.id);
    } catch (error) {
      if (!(error instanceof DeviceLimit || error instanceof RevokedDevice)) failed = true;
    }
  }
  if (failed) throw new Error("game_enrollment_pending");
}
