import { TerrainPageWorkerClient } from "../terrain/terrain-page-worker-client";
import { createAllBiomesTerrainRequest } from "../terrain/verification/terrain-verification-fixtures";
import { afterEach, expect, it, vi } from "vitest";
import { RealmGridBuilds } from "./hexception-grid-builds";

afterEach(() => vi.useRealTimers());

/**
 * A scene's grid as the realm view keeps it: each build lays out its cells over the shared state, the terrain worker
 * answers page requests in the order they were sent, and presenting draws a page over whatever cells are laid out then.
 */
function realmScene() {
  const builds = new RealmGridBuilds();
  const replies: Array<() => void> = [];
  const presented: Array<{ page: number; cells: number }> = [];
  const released: number[] = [];
  let cells = 0;
  let built = 0;
  const update = () => {
    built += 1;
    const build = built;
    builds.start({
      loadModels: () => Promise.resolve(),
      layOut: () => {
        cells = build;
        return build;
      },
      preparePage: (layout) => new Promise<number>((resolve) => replies.push(() => resolve(layout))),
      present: (page) => presented.push({ page, cells }),
      release: (layout) => released.push(layout),
    });
  };
  const replyNext = async () => {
    const answered = released.length + 1;
    replies.shift()!();
    await vi.waitFor(() => expect(released).toHaveLength(answered));
  };
  return { builds, update, replyNext, presented, released };
}

it("presents only the latest build when the realm updates again before the first page comes back", async () => {
  const scene = realmScene();
  scene.update();
  scene.update();

  await scene.replyNext();
  await scene.replyNext();

  expect(scene.presented).toEqual([{ page: 2, cells: 2 }]);
  expect(scene.released).toEqual([1, 2]);
});

it("presents nothing of a build whose realm was left before its page came back", async () => {
  const scene = realmScene();
  scene.update();
  scene.builds.supersede();

  await scene.replyNext();

  expect(scene.presented).toEqual([]);
  expect(scene.released).toEqual([1]);
});

it("lets a frame through after laying a realm out, and another after presenting it", async () => {
  vi.useFakeTimers();
  const presented: number[] = [];
  const builds = new RealmGridBuilds();
  builds.start({
    layOut: () => 1,
    loadModels: () => Promise.resolve(),
    preparePage: (layout) => Promise.resolve(layout),
    present: (page) => {
      presented.push(page);
      requestAnimationFrame(() => (drawnBeforeBuilt = !isBuilt));
    },
    release: () => {},
  });
  let isBuilt = false;
  let drawnBeforeBuilt = false;
  void builds.whenBuilt().then(() => (isBuilt = true));

  await vi.advanceTimersByTimeAsync(0);
  let framePassed = false;
  requestAnimationFrame(() => (framePassed = presented.length === 0));
  await vi.runAllTimersAsync();

  expect(framePassed).toBe(true);
  expect(presented).toEqual([1]);
  expect([drawnBeforeBuilt, isBuilt]).toEqual([true, true]);
});

it("presents a build once its buildings' models are in, and nothing of one whose realm was left meanwhile", async () => {
  vi.useFakeTimers();
  const builds = new RealmGridBuilds();
  const presented: number[] = [];
  let modelsIn = () => {};
  const start = () =>
    builds.start({
      layOut: () => presented.length + 1,
      loadModels: () => new Promise<void>((resolve) => (modelsIn = resolve)),
      preparePage: (layout) => Promise.resolve(layout),
      present: (page) => presented.push(page),
      release: () => {},
    });

  start();
  await vi.advanceTimersByTimeAsync(0);
  expect(presented).toEqual([]);
  modelsIn();
  await vi.runAllTimersAsync();
  await builds.whenBuilt();
  expect(presented).toEqual([1]);

  start();
  builds.supersede();
  modelsIn();
  await vi.runAllTimersAsync();
  await builds.whenBuilt();
  expect(presented).toEqual([1]);
});

it("is built only once the latest build has presented, not when a superseded one settles", async () => {
  const scene = realmScene();
  scene.update();
  let built = false;
  void scene.builds.whenBuilt().then(() => (built = true));
  scene.update();

  await scene.replyNext();
  expect(built).toBe(false);

  await scene.replyNext();
  expect(built).toBe(true);
  expect(scene.presented).toEqual([{ page: 2, cells: 2 }]);
});

it.each(["leave", "failure"])("settles a pending Realm page on %s and releases its layout", async (end) => {
  const postMessage = vi.fn();
  const worker = new EventTarget();
  vi.stubGlobal(
    "Worker",
    class {
      addEventListener = worker.addEventListener.bind(worker);
      removeEventListener = worker.removeEventListener.bind(worker);
      postMessage = postMessage;
      terminate = vi.fn();
    },
  );
  const client = new TerrainPageWorkerClient();
  try {
    const builds = new RealmGridBuilds();
    const present = vi.fn(),
      release = vi.fn();
    builds.start({
      layOut: () => createAllBiomesTerrainRequest(),
      loadModels: async () => {},
      preparePage: (layout) => client.prepare(layout),
      present,
      release,
    });
    const waiting = builds.whenBuilt();
    expect(postMessage).toHaveBeenCalledOnce();
    if (end === "leave") {
      builds.supersede();
      client.dispose();
      await expect(waiting).resolves.toBeUndefined();
    } else {
      worker.dispatchEvent(Object.assign(new Event("error"), { message: "page build failed" }));
      await expect(waiting).rejects.toThrow("page build failed");
    }
    expect(present).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledOnce();
  } finally {
    client.dispose();
    vi.unstubAllGlobals();
  }
});
