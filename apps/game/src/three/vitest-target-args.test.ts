import { expect, it } from "vitest";

import { normalizeVitestTargetArgs } from "../../scripts/vitest-target-args.mjs";
import { nonEmpty } from "@/testing/non-empty";

it("normalizeVitestTargetArgs holds to each of its rules", () => {
  const cases: [string, Parameters<typeof normalizeVitestTargetArgs>, unknown][] = [
    [
      "drops the pnpm-injected separator before forwarding file targets",
      [["--", "src/three/webgpu-renderer-backend.test.ts"]],
      ["src/three/webgpu-renderer-backend.test.ts"],
    ],
    [
      "preserves already-normalized vitest arguments",
      [["src/three/renderer-diagnostics.test.ts", "--reporter=dot"]],
      ["src/three/renderer-diagnostics.test.ts", "--reporter=dot"],
    ],
  ];
  for (const [rule, input, expected] of nonEmpty(cases)) {
    expect(normalizeVitestTargetArgs(...input), rule).toEqual(expected);
  }
});
