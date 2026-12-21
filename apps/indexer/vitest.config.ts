import { defineConfig } from "vitest/config";
import { realEngineTests } from "../../tooling/vitest/real-engine-tests";

export default defineConfig({
  plugins: [realEngineTests()],
  test: {
    environment: "node",
  },
});
