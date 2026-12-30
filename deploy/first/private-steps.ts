import { PublicError } from "./errors";
import { Platform } from "./platform";
import { PrivateStore } from "./private-store";
import { runSteps, type Step } from "./run";
import { environments, root, type Environment, type Inputs, type Target } from "./settings";

export interface PrivateContext {
  target: Target;
  store: PrivateStore;
  platform: Platform;
  output: (line: string) => void;
}

export interface PrivateRun {
  environment: Environment;
  directory: string;
  apply: boolean;
}

export async function runPrivateSteps(
  { environment, directory, apply }: PrivateRun,
  steps: (context: PrivateContext) => Step[],
): Promise<boolean> {
  process.umask(0o077);
  const target = environments[environment];
  const store = new PrivateStore(directory, root, apply);
  const platform = new Platform(target, setUpInputs(store, environment), store, apply);
  const output = console.log;
  output(apply ? "Applying the missing steps." : "DRY RUN: nothing is made or sent.");
  const unlock = apply ? store.lock() : () => {};
  try {
    return await runSteps(steps({ target, store, platform, output }), apply, output);
  } finally {
    unlock();
  }
}

export function setUpInputs(store: PrivateStore, environment: Environment): Inputs {
  if (store.read<{ environment: string }>("deployment.json")?.environment !== environment)
    throw new PublicError("The private directory belongs to another environment, or setup has not run");
  const inputs = store.read<Inputs>("inputs.json");
  if (!inputs?.cloudflareToken) throw new PublicError("Run setup for this environment first");
  return inputs;
}
