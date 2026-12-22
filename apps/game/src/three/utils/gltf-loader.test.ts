import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.hoisted(() => vi.stubGlobal("__MODEL_URLS__", {}));
import { gltfLoader } from "./gltf-loader";

const EMPTY_MODEL = JSON.stringify({ asset: { version: "2.0" }, scenes: [{}], scene: 0 });
type Asked = { url: string; signal: AbortSignal };
type Answer = (asked: Asked) => Promise<Response>;

const NEVER: Answer = ({ signal }) =>
  new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));

let startOfTest = Date.now();
let asked: string[] = [];

const answerModelsWith = (...answers: Answer[]) =>
  vi.stubGlobal("fetch", (request: Asked) => {
    asked.push(request.url);
    return answers[asked.length - 1]!(request);
  });

beforeEach(() => {
  startOfTest += 3_600_000;
  asked = [];
  vi.useFakeTimers({ now: startOfTest, toFake: ["setTimeout", "clearTimeout", "Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("ProgressEvent", class extends Event {});
  vi.stubGlobal(
    "Request",
    class {
      readonly signal: AbortSignal;
      constructor(
        readonly url: string,
        { signal }: { signal: AbortSignal },
      ) {
        this.signal = signal;
      }
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("asks again for a model whose answer is lost", async () => {
  answerModelsWith(NEVER, async () => new Response(EMPTY_MODEL));
  const loading = gltfLoader.loadAsync("/models/lost-once.gltf");

  await vi.advanceTimersByTimeAsync(19_000);
  expect(asked).toEqual(["/models/lost-once.gltf"]);
  await vi.advanceTimersByTimeAsync(2_000);

  await expect(loading).resolves.toMatchObject({ asset: { version: "2.0" } });
  expect(asked).toEqual(["/models/lost-once.gltf", "/models/lost-once.gltf"]);
});

it("gives a model up when its second answer is lost too", async () => {
  answerModelsWith(NEVER, NEVER);
  const loading = expect(gltfLoader.loadAsync("/models/lost-twice.gltf")).rejects.toThrow("/models/lost-twice.gltf");

  await vi.advanceTimersByTimeAsync(41_000);

  await loading;
  expect(asked).toHaveLength(2);
});

it("asks for a model it gave up as soon as the map wants it again", async () => {
  answerModelsWith(NEVER, NEVER, async () => new Response(EMPTY_MODEL));
  const lost = "/models/lost-for-a-while.gltf";
  const givenUp = expect(gltfLoader.loadAsync(lost)).rejects.toThrow(lost);
  await vi.advanceTimersByTimeAsync(41_000);
  await givenUp;

  await expect(gltfLoader.loadAsync(lost)).resolves.toMatchObject({ asset: { version: "2.0" } });
  expect(asked).toEqual([lost, lost, lost]);
});

it("lets a model wait its turn while a slow connection still brings another", async () => {
  let slow!: ReadableStreamDefaultController<Uint8Array>;
  const slowBody = new ReadableStream<Uint8Array>({ start: (controller) => void (slow = controller) });
  let answerWaiting!: (response: Response) => void;
  answerModelsWith(
    async () => new Response(slowBody),
    () => new Promise((resolve) => (answerWaiting = resolve)),
  );
  const downloading = gltfLoader.loadAsync("/models/slow.gltf");
  const waiting = gltfLoader.loadAsync("/models/waiting.gltf");
  const bytes = new TextEncoder().encode(EMPTY_MODEL);

  for (const at of bytes.keys()) {
    if (at % 10 === 0) await vi.advanceTimersByTimeAsync(9_000);
    slow.enqueue(bytes.slice(at, at + 1));
  }
  slow.close();
  answerWaiting(new Response(EMPTY_MODEL));

  await Promise.all([downloading, waiting]);
  expect(asked).toEqual(["/models/slow.gltf", "/models/waiting.gltf"]);
});
