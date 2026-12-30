// @vitest-environment node
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { expect, it } from "vitest";

const PROBE = readFileSync(new URL("./probe.js", import.meta.url), "utf8");

/**
 * The probe installed on a page whose GPU device, queue, render pass and WebGL2 context do nothing; `frame()` ends a
 * frame and reads what the probe recorded for it.
 */
function probedPage(globals = {}) {
  let now = 0;
  const gpuDone = [];
  class GPUQueue {
    writeBuffer() {}
    submit() {}
    onSubmittedWorkDone() {
      return new Promise((resolve) => gpuDone.push(resolve));
    }
  }
  class GPUTexture {
    destroy() {}
  }
  class GPUBuffer {
    destroy() {}
  }
  class GPUDevice {
    createTexture() {
      return new GPUTexture();
    }
    createBuffer() {
      return new GPUBuffer();
    }
  }
  class GPURenderPassEncoder {
    draw() {}
    drawIndexed() {}
  }
  let linkMs = 0;
  class WebGL2RenderingContext {
    get LINK_STATUS() {
      return 0x8b82;
    }
    shaderSource() {}
    attachShader() {}
    getProgramParameter() {
      now += linkMs;
      return true;
    }
    bufferData() {}
    bufferSubData() {}
    drawArrays() {}
    drawElementsInstanced() {}
  }
  let pending = [];
  let frames = 0;
  const window = { GPUBuffer, GPUDevice, GPUQueue, GPURenderPassEncoder, GPUTexture, WebGL2RenderingContext };
  const page = {
    window,
    WebSocket: class {},
    performance: { now: () => now, timeOrigin: 0 },
    location: { origin: "https://probe.test" },
    setInterval: () => 0,
    clearInterval: () => {},
    setTimeout: () => 0,
    requestAnimationFrame: (callback) => pending.push(callback),
    addEventListener: () => {},
    URL,
    EventTarget,
    ...globals,
  };
  vm.runInNewContext(PROBE, page);
  // Every frame callback due runs, the probe's own and the page's, each scheduling its next.
  const lastFrame = () => {
    frames += 1;
    const due = pending;
    pending = [];
    due.forEach((callback) => callback(frames * 16));
    return JSON.parse(window.__playtest.read());
  };
  return {
    /** The page's own frame loop: each frame's callback runs for `ms`. */
    animate(ms) {
      const loop = () => {
        now += ms;
        page.requestAnimationFrame(loop);
      };
      page.requestAnimationFrame(loop);
    },
    /** One submit whose work the GPU reports done `ms` later. */
    async submitTakingGpu(ms) {
      this.queue.submit([]);
      now += ms;
      gpuDone.shift()();
      await Promise.resolve();
    },
    linkTakes(ms) {
      linkMs = ms;
    },
    advance(ms) {
      now += ms;
    },
    read: () => JSON.parse(window.__playtest.read()),
    callbackMs: () => lastFrame().callbackMs.at(-1),
    gpuDoneMs: () => lastFrame().gpuDoneMs.at(-1),
    device: new GPUDevice(),
    pass: new GPURenderPassEncoder(),
    window,
    queue: new GPUQueue(),
    gl: new WebGL2RenderingContext(),
    frame: () => lastFrame().gpu.at(-1).uploadBytes,
    vertices: () => lastFrame().vertices.at(-1),
    gpuMemory: () => lastFrame().gpuMemory,
  };
}

it("counts a WebGPU upload's bytes, a typed array's offset and size being its elements and an ArrayBuffer's bytes", () => {
  const page = probedPage();
  const floats = new Float32Array(8);

  page.queue.writeBuffer({}, 0, floats, 2, 4);
  expect(page.frame()).toBe(16);
  page.queue.writeBuffer({}, 0, floats, 2);
  expect(page.frame()).toBe(24);
  page.queue.writeBuffer({}, 0, floats);
  expect(page.frame()).toBe(32);
  page.queue.writeBuffer({}, 0, floats.buffer, 8, 12);
  expect(page.frame()).toBe(12);
  page.queue.writeBuffer({}, 0, floats.buffer, 8);
  expect(page.frame()).toBe(24);
});

it("counts a WebGL2 upload's bytes the same way, a zero length running to the end", () => {
  const page = probedPage();
  const shorts = new Uint16Array(10);

  page.gl.bufferData(0, shorts, 0, 4, 3);
  expect(page.frame()).toBe(6);
  page.gl.bufferData(0, shorts, 0, 4, 0);
  expect(page.frame()).toBe(12);
  page.gl.bufferData(0, 64, 0);
  expect(page.frame()).toBe(64);
  page.gl.bufferSubData(0, 0, shorts, 6);
  expect(page.frame()).toBe(8);
  page.gl.bufferSubData(0, 0, shorts.buffer);
  expect(page.frame()).toBe(20);
});

it("counts the vertices a frame drew, instances included, WebGPU's and WebGL2's", () => {
  const page = probedPage();

  page.pass.drawIndexed(300, 4);
  page.pass.draw(6);
  page.gl.drawElementsInstanced(4, 36, 0, 0, 10);
  page.gl.drawArrays(4, 0, 3);
  expect(page.vertices()).toBe(1200 + 6 + 360 + 3);
  expect(page.vertices()).toBe(0);
});

it("holds each WebGPU texture's and buffer's size from its creation until it is destroyed", () => {
  const page = probedPage();

  const colour = page.device.createTexture({ size: [1024, 1024], format: "rgba8unorm", mipLevelCount: 11 });
  page.device.createTexture({ size: { width: 512, height: 512, depthOrArrayLayers: 4 }, format: "astc-4x4-unorm" });
  const vertices = page.device.createBuffer({ size: 4096 });
  expect(page.gpuMemory()).toEqual({
    textures: 2,
    textureBytes: Math.round((1024 * 1024 * 4 * 4) / 3) + 512 * 512 * 4,
    buffers: 1,
    bufferBytes: 4096,
  });

  colour.destroy();
  vertices.destroy();
  expect(page.gpuMemory()).toEqual({ textures: 1, textureBytes: 512 * 512 * 4, buffers: 0, bufferBytes: 0 });
});

it("adds up what each three.js renderer says it holds, whatever draws it, and nothing else three.js announces", () => {
  const page = probedPage();
  const announce = (detail) => page.window.__THREE_DEVTOOLS__.dispatchEvent(new CustomEvent("observe", { detail }));
  const held = () => JSON.parse(page.window.__playtest.heldByTheRenderers());
  expect(held()).toEqual({ bytes: 0, textures: 0, geometries: 0 });

  const memory = { total: 1_000, textures: 2, geometries: 3 };
  announce({ info: { memory } });
  announce({ info: { memory: { total: 500, textures: 1, geometries: 1 } } });
  announce({ isScene: true });
  memory.total = 4_000;

  expect(held()).toEqual({ bytes: 4_500, textures: 3, geometries: 4 });
});

it("times the page's frame callbacks per frame: the script time a 60 Hz interval hides", () => {
  const page = probedPage();

  page.animate(5);
  page.callbackMs();
  expect(page.callbackMs()).toBe(5);
});

it("times a frame's GPU work from its first submit to the GPU reporting it done", async () => {
  const page = probedPage();

  await page.submitTakingGpu(3);
  await page.submitTakingGpu(4);
  expect(page.gpuDoneMs()).toBe(7);
  expect(page.gpuDoneMs()).toBe(null);
});

it("reports the first frame a watched condition holds in, once", () => {
  const page = probedPage();
  page.window.level = 1;
  page.window.__playtest.watch("raised", "window.level === 2");

  page.frame();
  page.window.level = 2;
  page.frame();
  page.frame();

  expect(JSON.parse(page.window.__playtest.read()).watched).toEqual([{ name: "raised", t: 32, at: 0 }]);
});

it("keeps each page's life across a reload: why the page left, the code that asked, and how the next one opened", () => {
  const stored = new Map();
  const sessionStorage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
  const listeners = {};
  const navigation = { addEventListener: (type, listener) => (listeners[type] = listener) };
  probedPage({ sessionStorage, navigation });

  listeners.navigate({
    navigationType: "push",
    destination: { url: "https://probe.test/play?col=1", sameDocument: true },
  });
  listeners.navigate({
    navigationType: "reload",
    destination: { url: "https://probe.test/play", sameDocument: false },
  });
  const reloaded = probedPage({ sessionStorage, navigation });

  const life = JSON.parse(reloaded.window.__playtest.read()).pageLife;
  expect(life.map(({ kind, type, to }) => [kind, type, to])).toEqual([
    ["opened", undefined, undefined],
    ["leaving", "reload", "/play"],
    ["opened", undefined, undefined],
  ]);
  expect(life[1].stack.length).toBeGreaterThan(0);
});

it("times the wait on each WebGL2 program's link status, named by the kind of program", () => {
  const page = probedPage();
  const vertex = {};
  const fragment = {};
  const program = {};
  page.gl.shaderSource(
    vertex,
    "layout(location = 0) in vec3 position;\nlayout(location = 1) in vec4 terrainTint;\ngl_Position = p;",
  );
  page.gl.shaderSource(fragment, "layout(location = 0) out vec4 color;");
  page.gl.attachShader(program, vertex);
  page.gl.attachShader(program, fragment);
  page.linkTakes(900);

  page.gl.getProgramParameter(program, page.gl.LINK_STATUS);
  page.gl.getProgramParameter(program, 0x8b89);

  expect(page.read().programLinks).toEqual([[0, 900, "gl 1 out terrainTint", expect.stringMatching(/^[0-9a-f]{6}$/)]]);
  expect(JSON.parse(page.window.__playtest.slowLinks(500))).toEqual([
    [
      0,
      900,
      [
        "layout(location = 0) in vec3 position;\nlayout(location = 1) in vec4 terrainTint;\ngl_Position = p;",
        "layout(location = 0) out vec4 color;",
      ],
    ],
  ]);
  expect(JSON.parse(page.window.__playtest.slowLinks(1_000))).toEqual([]);
});

it("reads a long frame that has ended before its observer is called", () => {
  const ended = [];
  class PerformanceObserver {
    constructor(record) {
      this.record = record;
    }
    observe({ type }) {
      this.type = type;
    }
    takeRecords() {
      return this.type === "long-animation-frame" ? ended.splice(0) : [];
    }
  }
  const page = probedPage({ PerformanceObserver });
  ended.push({ startTime: 10, duration: 11_600, blockingDuration: 11_550, scripts: [], styleAndLayoutStart: 0 });

  expect(page.read().loafs.map((loaf) => loaf.durationMs)).toEqual([11_600]);
});

it("pans as far on a busy page as on an idle one, and reports the pan running until its last key is let go", async () => {
  const keysSentBy = async (timerLateMs) => {
    const sent = [];
    const page = probedPage({
      document: {
        body: {
          dispatchEvent: (event) =>
            sent.push(`${event.type} ${event.code}${page.window.__playtest.panning() ? "" : " after the pan"}`),
        },
      },
      KeyboardEvent: class {
        constructor(type, { code }) {
          Object.assign(this, { type, code });
        }
      },
      setTimeout: (resolve, ms) => {
        page.advance(ms + timerLateMs);
        queueMicrotask(resolve);
        return 0;
      },
    });
    await page.window.__playtest.pan(["KeyD", "KeyW"], 400);
    expect(page.window.__playtest.panning()).toBe(false);
    return sent;
  };

  const idle = await keysSentBy(0);
  expect(await keysSentBy(500)).toEqual(idle);
  expect(idle).toEqual([
    ...Array(13).fill("keydown KeyD"),
    "keyup KeyD",
    ...Array(13).fill("keydown KeyW"),
    "keyup KeyW",
  ]);
});
