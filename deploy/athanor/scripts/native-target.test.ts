import { describe, expect, test } from "bun:test";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../..");

async function runWithoutTarget(environment: Record<string, string>) {
  const command = ["config/deployer/clean/cli/deploy-world.ts", "--manifest", "unused", "--seed", "unused"];
  const child = Bun.spawn([process.execPath, ...command], {
    cwd: root,
    env: environment,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [status, error] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  expect(status).not.toBe(0);
  return error;
}

describe("native deployment target is explicit", () => {
  const target = { DEPLOYER_ACCOUNT_ADDRESS: "0x1", RPC_URL: "http://127.0.0.1:1" };

  for (const name of Object.keys(target)) {
    test(`the deployer refuses missing ${name} before contacting the chain`, async () => {
      const environment: Record<string, string> = { ...target };
      delete environment[name];
      expect(await runWithoutTarget(environment)).toContain(`${name} is required`);
    });
  }

  test("the package mounts the protected operator file instead of rendering its value", async () => {
    const compose = Bun.YAML.parse(await Bun.file(resolve(root, "deploy/shard/compose.yml")).text()) as {
      services: Record<
        string,
        {
          environment?: Record<string, unknown>;
          volumes?: { target?: string; read_only?: boolean; bind?: { create_host_path?: boolean } }[];
        }
      >;
    };
    for (const [name, service] of Object.entries(compose.services)) {
      const environment = service.environment ?? {};
      expect(Object.hasOwn(environment, "OPERATOR_TOKEN")).toBe(false);
      if (["prepare", "init", "harness"].includes(name)) {
        expect(Object.hasOwn(environment, "OPERATOR_TOKEN_FILE")).toBe(false);
        const mount = service.volumes?.find((volume) => volume.target === "/opt/athanor/operator-token");
        expect(mount?.read_only).toBe(true);
        expect(mount?.bind?.create_host_path).toBe(false);
      } else expect(Object.hasOwn(environment, "OPERATOR_TOKEN_FILE")).toBe(false);
    }
  });
});
