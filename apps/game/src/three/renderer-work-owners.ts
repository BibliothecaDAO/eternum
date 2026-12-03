import { runWithFrameWorkOwner } from "./frame-work-owner";
import { COMPILE_HOT_PATHS, UPLOAD_HOT_PATHS } from "./gpu-backend-hot-path-instrumentation";

type Method = (...args: unknown[]) => unknown;

export interface OwnedRenderer {
  backend: Record<string, unknown>;
  debug: { onNodeBuilderCreated: ((builder: { build: () => unknown }) => void) | null };
}

export function ownRendererWork(renderer: OwnedRenderer): void {
  ownMethods(renderer.backend, COMPILE_HOT_PATHS, "render:compile");
  ownMethods(renderer.backend, UPLOAD_HOT_PATHS, "render:upload");
  renderer.debug.onNodeBuilderCreated = (builder) => {
    const build = builder.build.bind(builder);
    builder.build = () => runWithFrameWorkOwner("render:compile", build);
  };
}

function ownMethods(target: Record<string, unknown>, names: readonly string[], owner: string): void {
  for (const name of names) {
    const method = target[name];
    if (typeof method !== "function") continue;
    target[name] = (...args: unknown[]) => runWithFrameWorkOwner(owner, () => (method as Method).apply(target, args));
  }
}
