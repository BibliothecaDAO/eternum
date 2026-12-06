import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { holdProfiles } from "./profile-lock.mjs";
import { Cancelled, createRunOwner } from "./run-owner.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const PROFILE_LOCK = join(HERE, "profile-lock.mjs");
const RUN_OWNER = join(HERE, "run-owner.mjs");

let dir;
let profile;
let said;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "profile-lock-"));
  profile = join(dir, "player@example.com");
  said = [];
  vi.spyOn(console, "error").mockImplementation((line) => said.push(line));
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

const otherJobHolding = (profilePath, heldMs) =>
  new Promise((resolveHeld) => {
    const job = spawn(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { holdProfiles } from ${JSON.stringify(PROFILE_LOCK)};
         import { createRunOwner } from ${JSON.stringify(RUN_OWNER)};
         await holdProfiles([${JSON.stringify(profilePath)}], createRunOwner());
         console.log("held");
         setTimeout(() => {}, ${heldMs});`,
      ],
      { stdio: ["ignore", "pipe", "inherit"] },
    );
    job.stdout.on("data", () => resolveHeld(job));
  });

const settled = (promise) => {
  const state = { done: false };
  promise.then(
    () => (state.done = true),
    () => (state.done = true),
  );
  return state;
};

it("waits while another job holds the player's profile, naming it once, and takes it when that job ends", async () => {
  const job = await otherJobHolding(profile, 1_500);
  const owner = createRunOwner();

  const hold = holdProfiles([profile], owner);
  const state = settled(hold);
  await vi.waitFor(() => expect(said).toEqual([`profile ${profile} is in use by process ${job.pid}: waiting for it`]));
  expect(state.done).toBe(false);

  const release = await hold;
  expect(readFileSync(`${profile}.lock`, "utf8")).toBe(String(process.pid));
  await release();
  expect(readdirSync(dir)).toEqual([]);
}, 10_000);

it("stops waiting for a profile in use when the run is cancelled", async () => {
  const job = await otherJobHolding(profile, 5_000);
  const owner = createRunOwner();

  const hold = holdProfiles([profile], owner);
  await vi.waitFor(() => expect(said).toHaveLength(1));
  owner.cancel("stop");

  await expect(hold).rejects.toBeInstanceOf(Cancelled);
  job.kill();
}, 10_000);

it("refuses at once a profile this run already holds, rather than waiting on itself", async () => {
  const owner = createRunOwner();
  const release = await holdProfiles([profile], owner);

  await expect(holdProfiles([profile], owner)).rejects.toThrow(
    `this process already holds ${profile}.lock: one run opens a profile once`,
  );
  await release();
});

it("takes a run's profiles in one order whatever order they are named, holding none it waits behind", async () => {
  const first = join(dir, "a@example.com");
  const second = join(dir, "b@example.com");
  const job = await otherJobHolding(first, 1_500);
  const owner = createRunOwner();

  const hold = holdProfiles([second, first], owner);
  await vi.waitFor(() => expect(said).toEqual([`profile ${first} is in use by process ${job.pid}: waiting for it`]));
  expect(existsSync(`${second}.lock`)).toBe(false);

  const release = await hold;
  expect([readFileSync(`${first}.lock`, "utf8"), readFileSync(`${second}.lock`, "utf8")]).toEqual([
    String(process.pid),
    String(process.pid),
  ]);
  await release();
  expect([existsSync(`${first}.lock`), existsSync(`${second}.lock`)]).toEqual([false, false]);
}, 10_000);
