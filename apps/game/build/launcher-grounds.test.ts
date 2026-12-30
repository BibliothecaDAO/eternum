import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";
import { expect, it, onTestFinished } from "vitest";

import { servedLauncherGrounds } from "./launcher-grounds";

async function serveGroundsMadeBy(shape: string) {
  const root = await mkdtemp(join(tmpdir(), "launcher-grounds-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const launcher = join(root, "src/three/launcher");
  await mkdir(launcher, { recursive: true });
  const shapeTheLand = (code: string) => writeFile(join(launcher, "shape.ts"), code);
  await shapeTheLand(shape);
  await writeFile(
    join(launcher, "ground-maker.ts"),
    `import { shape } from "./shape";
export const makeGroundFiles = async () => new Map([["grounds/isle.land", new TextEncoder().encode(shape + Math.random())]]);`,
  );

  const server = await createServer({
    configFile: false,
    root,
    logLevel: "silent",
    server: { port: 0, host: "127.0.0.1" },
    plugins: [servedLauncherGrounds()],
  });
  onTestFinished(() => server.close());
  await server.listen();
  const land = async (status = 200) => {
    const response = await fetch(`${server.resolvedUrls!.local[0]}models/grounds/isle.land`, {
      headers: { Connection: "close" },
    });
    expect(response.status).toBe(status);
    return response.text();
  };
  return { land, shapeTheLand };
}

it("serves the land of the code as it stands, made again only once that code changed", async () => {
  const { land, shapeTheLand } = await serveGroundsMadeBy('export const shape = "round";');
  const round = await land();
  expect(round).toMatch(/^round/);
  expect(await land()).toBe(round);

  await shapeTheLand('export const shape = "long";');
  expect(await land()).toMatch(/^long/);
});

it("serves the land again once code that could not be read is mended", async () => {
  const { land, shapeTheLand } = await serveGroundsMadeBy("export const shape = ;");
  await land(500);

  await shapeTheLand('export const shape = "round";');
  expect(await land()).toMatch(/^round/);
});
