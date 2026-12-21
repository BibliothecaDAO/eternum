import { vi } from "vitest";

const REAL_ENGINE_LIMIT_MS = 180_000;

vi.setConfig({ testTimeout: REAL_ENGINE_LIMIT_MS, hookTimeout: REAL_ENGINE_LIMIT_MS });
