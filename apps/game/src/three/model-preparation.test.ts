// @vitest-environment node
import { Group, PerspectiveCamera, Scene } from "three";
import { afterEach, expect, it, vi } from "vitest";
vi.hoisted(() => vi.stubGlobal("__MODEL_URLS__", {}));
import {
  beginModelPreparation,
  beginOpeningView,
  openingViewShare,
  tellFirstPicturesDrawn,
  tellGroundStands,
  tellProgramsReady,
  whenModelPreparationSettles,
} from "./model-preparation";
import { createPipelineCompiler } from "./pipeline-compiler";
import { gltfLoader } from "./utils/gltf-loader";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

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

const load = (count: number) => () => Array.from({ length: count }, () => beginModelPreparation()());

const sharesAfter = (steps: (() => void)[]): number[] => {
  beginOpeningView();
  return [
    openingViewShare(),
    ...steps.map((step) => {
      step();
      return openingViewShare();
    }),
  ];
};

it("counts for the opening view its ground, then its models, its programs and the pictures it draws, a quarter each", () => {
  load(9)();
  const programs = [() => tellProgramsReady(0.5), () => tellProgramsReady(1)];
  const pictures = [() => tellFirstPicturesDrawn(0.5), () => tellFirstPicturesDrawn(1)];
  expect(sharesAfter([load(3), load(12), tellGroundStands, load(10), load(10), ...programs, ...pictures])).toEqual([
    0, 0.05, 0.25, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1,
  ]);
});

it("counts the models a large land asks for once its ground stands apart from the ground's own loads", () => {
  let ended = () => {};
  const asked = () => {
    load(30)();
    ended = beginModelPreparation();
    load(29)();
  };
  expect(sharesAfter([load(60), tellGroundStands, asked, () => ended()])).toEqual([
    0,
    0.25,
    0.25,
    0.25 + (0.25 * 59) / 60,
    0.5,
  ]);
});

it("counts every load of an opening view that needs fewer as done once its programs are being prepared", () => {
  expect(sharesAfter([load(1), tellGroundStands, () => tellProgramsReady(1)]).at(-1)).toBe(0.75);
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
  vi.stubGlobal("ProgressEvent", class extends Event {});
  vi.stubGlobal(
    "Request",
    class {
      constructor(readonly url: string) {}
    },
  );
  vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (answer = (body) => resolve(new Response(body)))));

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
