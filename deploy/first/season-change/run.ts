import { PublicError } from "../errors";
import type { Observation } from "../run";
import type { ChangeFacts, ChangeStep, Command } from "./steps";

export interface Chosen {
  step: string;
  go?: string;
}

export interface Runner {
  execute: (command: Command) => Promise<void>;
  read: () => Promise<ChangeFacts>;
  start: (step: string) => void;
  finish: () => void;
  record: (what: NonNullable<ChangeStep["record"]>) => void;
  output: (line: string) => void;
}

export async function showSteps(steps: ChangeStep[], { read, output }: Pick<Runner, "read" | "output">) {
  const facts = await read();
  let blocked = false;
  for (const [index, step] of steps.entries()) {
    const seen: Observation | null = blocked ? null : await step.look(facts);
    output(`${String(index + 1).padStart(2)} ${step.id}: ${step.does}`);
    output(`   ${stateOf(step, seen, facts)}`);
    output(`   way back: ${step.wayBack}`);
    blocked ||= !seen || isNext(step, seen, facts);
  }
}

export async function runStep(steps: ChangeStep[], { step: id, go }: Chosen, runner: Runner): Promise<boolean> {
  const step = await nextStep(steps, await runner.read());
  if (!step) throw new PublicError("Every step is done");
  if (step.id !== id) throw new PublicError(`The next step is ${step.id}, not ${id}`);
  const before = await step.look(await runner.read());
  if (before.waiting) throw new PublicError(`${id} waits: ${before.waiting}`);
  if (step.approve && !(await isApproved(step, go, runner))) return false;
  const commands = typeof step.commands === "function" ? step.commands(await runner.read()) : step.commands;
  runner.start(id);
  for (const command of commands) await runner.execute(command);
  if (step.record) runner.record(step.record);
  runner.finish();
  const after = await step.look(await runner.read());
  runner.output(`${id}: ${after.done ? "done" : "not done"}; ${after.detail}`);
  if (!after.done) throw new PublicError(`${id} ran but its check does not pass`);
  return true;
}

async function nextStep(steps: ChangeStep[], facts: ChangeFacts) {
  for (const step of steps) if (isNext(step, await step.look(facts), facts)) return step;
  return undefined;
}

const wasCutShort = (step: ChangeStep, { started }: ChangeFacts) => started === step.id;
const isNext = (step: ChangeStep, seen: Observation, facts: ChangeFacts) => !seen.done || wasCutShort(step, facts);

async function isApproved(step: ChangeStep, go: string | undefined, { execute, output }: Runner) {
  if (go === undefined) {
    for (const command of step.dryRun ?? []) await execute(command);
    const { of, token } = step.approve!();
    output(`Nothing was sent. On the owner's go for ${of}: --step ${step.id} --go ${token}`);
    return false;
  }
  const { of, token } = step.approve!();
  if (go !== token) throw new PublicError(`--go ${go} is not the approval of ${of}`);
  return true;
}

const stateOf = (step: ChangeStep, seen: Observation | null, facts: ChangeFacts) => {
  if (!seen) return "after the steps above";
  if (wasCutShort(step, facts)) return `next, again: it stopped before its end; ${seen.detail}`;
  if (seen.done) return `done; ${seen.detail}`;
  return `${seen.waiting ? "waiting" : step.approve ? "next, on the owner's go" : "next"}; ${seen.detail}`;
};
