import { PublicError, deploymentStage } from "./errors";
import { ProviderBusy } from "./mainnet";

export interface Observation {
  done: boolean;
  waiting?: string;
  detail: string;
}
export interface Step {
  name: string;
  payer: string;
  cost: string;
  inspect: () => Promise<Observation>;
  apply: () => Promise<void>;
}
/** Observations are the checkpoints. A local completion flag never substitutes for a remote result. */
export async function runSteps(steps: Step[], apply: boolean, output: (line: string) => void) {
  for (const step of steps) {
    deploymentStage(step.name);
    output(`Checking ${step.name}.`);
    let before: Observation;
    try {
      before = await step.inspect();
    } catch (error) {
      output(`${step.name}: could not be read: ${reasonOf(error)}; signer ${step.payer}; ${step.cost}`);
      throw error;
    }
    output(
      `${step.name}: ${before.done ? "done" : before.waiting ? "waiting" : "needed"}; ${before.detail}; signer ${step.payer}; ${step.cost}`,
    );
    if (before.done || !apply) continue;
    if (before.waiting) {
      output(before.waiting);
      return false;
    }
    await step.apply();
    const after = await step.inspect();
    if (!after.done) {
      output(after.waiting ?? `${step.name} is pending; run the same command again.`);
      return false;
    }
  }
  return true;
}

function reasonOf(error: unknown): string {
  if (error instanceof PublicError || error instanceof ProviderBusy) return error.message;
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "number" ? `the read failed with code ${code}` : "the read failed";
}
