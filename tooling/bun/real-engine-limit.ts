import { plugin } from "bun";

import { REAL_ENGINE_LIMIT_MS } from "../vitest/real-engine-limit-ms";

const LIMIT_THE_FILE = `import { setDefaultTimeout as limitTests } from "bun:test"; limitTests(${REAL_ENGINE_LIMIT_MS});`;

plugin({
  name: "real-engine-limit",
  setup(build) {
    build.onLoad({ filter: /\.test\.ts$/ }, async ({ path }) => ({
      contents: `${LIMIT_THE_FILE} ${await Bun.file(path).text()}`,
      loader: "ts",
    }));
  },
});
