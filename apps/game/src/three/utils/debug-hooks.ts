type DebugHookTarget = Record<string, unknown>;

export interface DebugHookInstallOptions {
  target?: Record<string, unknown> | null;
  isDev?: boolean;
}

function resolveDefaultTarget(): DebugHookTarget | null {
  if (typeof window !== "undefined") {
    return window as unknown as DebugHookTarget;
  }

  if (typeof globalThis !== "undefined") {
    return globalThis as DebugHookTarget;
  }

  return null;
}

function resolveIsDev(options: DebugHookInstallOptions): boolean {
  if (typeof options.isDev === "boolean") {
    return options.isDev;
  }

  return Boolean(import.meta.env?.DEV);
}

function resolveTarget(options: DebugHookInstallOptions): DebugHookTarget | null {
  if (options.target) {
    return options.target as DebugHookTarget;
  }

  return resolveDefaultTarget();
}

export function registerDebugHook(name: string, hook: unknown, options: DebugHookInstallOptions = {}): boolean {
  if (!resolveIsDev(options)) {
    return false;
  }

  const target = resolveTarget(options);
  if (!target) {
    return false;
  }

  target[name] = hook;
  return true;
}
