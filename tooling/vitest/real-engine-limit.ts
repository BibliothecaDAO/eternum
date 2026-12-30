import { vi } from "vitest";

import { REAL_ENGINE_LIMIT_MS } from "./real-engine-limit-ms";

vi.setConfig({ testTimeout: REAL_ENGINE_LIMIT_MS, hookTimeout: REAL_ENGINE_LIMIT_MS });
