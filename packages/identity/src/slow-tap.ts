import { Schema } from "effect";

export const SLOW_TAP_PATH = "/api/slow-tap";
export const SLOW_TAP_BYTES = 4_096;
export const SLOW_TAP_TEXT_LENGTH = 160;
const STEP_COUNT = 24;

const Text = Schema.String.pipe(Schema.check(Schema.isMaxLength(SLOW_TAP_TEXT_LENGTH)));

export const SlowTap = Schema.Struct({
  control: Text,
  command: Schema.optional(Text),
  page: Text,
  touch: Schema.Boolean,
  ms: Schema.Int,
  steps: Schema.Array(Schema.Struct({ name: Text, ms: Schema.Int })).pipe(Schema.check(Schema.isMaxLength(STEP_COUNT))),
  script: Schema.optional(Text),
});
export type SlowTap = typeof SlowTap.Type;
