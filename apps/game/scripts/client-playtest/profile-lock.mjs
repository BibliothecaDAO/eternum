import { linkSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

import { readUntil } from "./wait.mjs";

const PROFILE_WAIT_MS = 30 * 60_000;
const PROFILE_POLL_MS = 1_000;

const lockOf = (profile) => `${profile}.lock`;

const holderOf = (lock) => {
  try {
    return Number(readFileSync(lock, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return 0;
    throw error;
  }
};

const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

const takeLock = (lock) => {
  const mine = `${lock}.${process.pid}`;
  writeFileSync(mine, String(process.pid));
  try {
    linkSync(mine, lock);
    return true;
  } catch (error) {
    if (error.code === "EEXIST") return false;
    throw error;
  } finally {
    rmSync(mine, { force: true });
  }
};

const dropLock = (lock) => {
  if (holderOf(lock) === process.pid) rmSync(lock, { force: true });
};

const clearDeadHolder = (lock, dead) => {
  const aside = `${lock}.dead.${process.pid}`;
  try {
    renameSync(lock, aside);
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  try {
    if (holderOf(aside) !== dead) linkSync(aside, lock);
  } finally {
    rmSync(aside, { force: true });
  }
};

const takeOrFindHolder = (lock) => {
  for (;;) {
    if (takeLock(lock)) return null;
    const holder = holderOf(lock);
    if (!holder) continue;
    if (holder === process.pid) throw new Error(`this process already holds ${lock}: one run opens a profile once`);
    if (isAlive(holder)) return holder;
    clearDeadHolder(lock, holder);
  }
};

async function holdProfile(profile, owner) {
  const lock = lockOf(profile);
  let toldHolder = null;
  const tryHold = () => {
    const holder = takeOrFindHolder(lock);
    if (holder && holder !== toldHolder)
      console.error(`profile ${profile} is in use by process ${holder}: waiting for it`);
    toldHolder = holder;
    return holder;
  };
  const holder = await readUntil(tryHold, (found) => found === null, PROFILE_WAIT_MS, {
    everyMs: PROFILE_POLL_MS,
    pause: owner.sleep,
  });
  if (holder) {
    throw new Error(
      `profile ${profile} is still in use by process ${holder} after ${PROFILE_WAIT_MS / 60_000} minutes`,
    );
  }
  return owner.adopt(`profile lock ${lock}`, () => dropLock(lock));
}

export async function holdProfiles(profiles, owner) {
  const releases = [];
  for (const profile of [...new Set(profiles)].sort()) releases.push(await holdProfile(profile, owner));
  return async () => {
    for (const release of releases.reverse()) await release();
  };
}
