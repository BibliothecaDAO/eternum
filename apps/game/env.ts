import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as SchemaGetter from "effect/SchemaGetter";
import { resolveRendererBuildMode } from "./src/three/renderer-build-mode";

export const envSchema = Schema.Struct({
  VITE_PUBLIC_RENDERER_BUILD_MODE: Schema.String.pipe(
    Schema.decodeTo(
      Schema.declare(
        (value): value is ReturnType<typeof resolveRendererBuildMode> =>
          typeof value === "string" && value === resolveRendererBuildMode(value),
      ),
      {
        decode: SchemaGetter.transform(resolveRendererBuildMode),
        encode: SchemaGetter.transform(String),
      },
    ),
    Schema.withDecodingDefault(Effect.succeed("webgpu-auto")),
  ),
  // Version
  VITE_PUBLIC_GAME_VERSION: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed(""))),
});

type PublicEnv = typeof envSchema.Type;

/**
 * Every variable the app reads, each by its own name. Vite writes a bare `import.meta.env` into the bundle with every
 * VITE_ variable the build was given, so nothing reads it whole: a variable that is not listed here, a retired paid
 * RPC key among them, can sit in the build environment and still never reach a browser. A test holds this list equal
 * to the schema's fields, and another fails the build on any bare `import.meta.env` in the app.
 */
export const suppliedPublicEnv: Record<string, string | boolean | undefined> = {
  VITE_PUBLIC_GAME_VERSION: import.meta.env.VITE_PUBLIC_GAME_VERSION,
  VITE_PUBLIC_RENDERER_BUILD_MODE: import.meta.env.VITE_PUBLIC_RENDERER_BUILD_MODE,
};

const resolveValidatedPublicEnv = (): PublicEnv =>
  Schema.decodeUnknownSync(envSchema, { errors: "all" })(
    Object.fromEntries(Object.entries(suppliedPublicEnv).filter(([, value]) => value !== undefined)),
  );

let env: PublicEnv;
try {
  env = resolveValidatedPublicEnv();
} catch (error) {
  console.error("❌ Invalid environment variables:", error);
  throw new Error("Invalid environment variables");
}

export { env };
