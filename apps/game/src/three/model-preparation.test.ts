// @vitest-environment node
import { Group, PerspectiveCamera, Scene } from "three";
import { afterEach, expect, it, vi } from "vitest";
import { whenModelPreparationSettles } from "./model-preparation";
import { createPipelineCompiler } from "./pipeline-compiler";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A compiler whose every compile waits for `finish()`, and the page's preparation it reports to. */
function heldCompiler() {
  const pending: Array<() => void> = [];
  const compile = createPipelineCompiler({
    getRenderer: () => ({ compileAsync: () => new Promise<void>((resolve) => pending.push(resolve)) }),
    getCamera: () => new PerspectiveCamera(),
  });
  const finish = async () => {
    await vi.waitFor(() => expect(pending.length).toBeGreaterThan(0));
    pending.shift()!();
  };
  return { compile, finish };
}

it("is settled at once when no model loads or compiles", async () => {
  await expect(whenModelPreparationSettles(1_000)).resolves.toBe("settled");
});

it("settles only after models compiled one after another have all finished", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const { compile, finish } = heldCompiler();
  const scene = new Scene();
  const loop = (async () => {
    for (const model of [new Group(), new Group()]) await compile(model, scene);
  })();
  let settled: string | null = null;
  void whenModelPreparationSettles(5_000).then((result) => (settled = result));

  await finish();
  await vi.advanceTimersByTimeAsync(1_000);
  expect(settled).toBeNull();

  await finish();
  await loop;
  await vi.advanceTimersByTimeAsync(1);
  expect(settled).toBe("settled");
});

it("counts a model the game's glTF loader is still fetching", async () => {
  let answer: (body: string) => void = () => {};
  vi.stubGlobal("__MODEL_URLS__", {});
  vi.stubGlobal("ProgressEvent", class extends Event {});
  vi.stubGlobal(
    "Request",
    class {
      constructor(readonly url: string) {}
    },
  );
  vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (answer = (body) => resolve(new Response(body)))));
  const { gltfLoader } = await import("./utils/gltf-loader");

  const loading = gltfLoader.loadAsync("/models/realms/city.gltf");
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let settled: string | null = null;
  void whenModelPreparationSettles(5_000).then((result) => (settled = result));
  await vi.advanceTimersByTimeAsync(1_000);
  expect(settled).toBeNull();

  answer(JSON.stringify({ asset: { version: "2.0" }, scenes: [{}], scene: 0 }));
  await loading;
  await vi.advanceTimersByTimeAsync(1);
  expect(settled).toBe("settled");
});

it("gives up after its bound while a compile never ends", async () => {
  const { compile, finish } = heldCompiler();
  const compiling = compile(new Group(), new Scene());
  await expect(whenModelPreparationSettles(20)).resolves.toBe("timed-out");
  await finish();
  await compiling;
});

it("waits for the work it is handed before it settles, within the same bound", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let workDone: () => void = () => {};
  const work = new Promise<void>((resolve) => (workDone = resolve));
  let settled: string | null = null;
  void whenModelPreparationSettles(5_000, work).then((result) => (settled = result));
  await vi.advanceTimersByTimeAsync(1_000);
  expect(settled).toBeNull();

  workDone();
  await vi.advanceTimersByTimeAsync(0);
  expect(settled).toBe("settled");
});

it("gives up after its bound while the work it is handed never ends", async () => {
  await expect(whenModelPreparationSettles(20, new Promise(() => {}))).resolves.toBe("timed-out");
});
