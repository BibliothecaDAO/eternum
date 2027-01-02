import { openedFrom, stranger } from "./callers";

type Command =
  | { type: "open"; urls: string[]; first: number; count: number; perTick: number }
  | { type: "progress"; index: number }
  | { type: "report" }
  | { type: "close" };

const port = self as unknown as {
  postMessage(message: unknown): void;
  onmessage: ((event: MessageEvent<Command>) => void) | null;
};
const LAG_TICK_MS = 10;
const CONNECT_TICK_MS = 100;
const BULK_BYTES = 65_536;
const clock = () => performance.timeOrigin + performance.now();
const sockets: WebSocket[] = [];
let heard: Float64Array[] = [];
let acting: Uint8Array = new Uint8Array();
let snapshotMs: number[] = [];
const snapshotBytes: number[] = [];
let streamedBytes = 0;
let closedCount = 0;
let first = 0;
let lagMs = 0;
let expected = clock() + LAG_TICK_MS;

setInterval(() => {
  const now = clock();
  lagMs = Math.max(lagMs, now - expected);
  expected = now + LAG_TICK_MS;
}, LAG_TICK_MS);

function bulk(text: string, snapshotted: boolean) {
  return { type: snapshotted ? "diff" : "snapshot", length: text.length };
}

function connect(url: string, client: number, count: number) {
  const opened = clock();
  let bytes = 0;
  let snapshotted = false;
  const socket = openedFrom(url, stranger());
  socket.onmessage = (event) => {
    const text = String(event.data);
    const message = (text.length > BULK_BYTES ? bulk(text, snapshotted) : JSON.parse(text)) as {
      type: string;
      block?: number;
      preconfirmed?: boolean;
    };
    bytes += text.length;
    streamedBytes += text.length;
    if (message.type === "hello") socket.send(JSON.stringify({ type: "resume", epoch: "", seq: 0 }));
    else if (message.type === "snapshot_end") {
      snapshotted = true;
      snapshotMs.push(clock() - opened);
      snapshotBytes.push(bytes);
    } else if (message.type === "diff") acting[client] = 1;
    else if (message.type === "head" && message.preconfirmed !== true) {
      const index = message.block! - first;
      if (index >= 0 && index < count && heard[client]![index] === 0) heard[client]![index] = clock();
    }
  };
  socket.onclose = () => closedCount++;
  sockets.push(socket);
}

function open(urls: string[], count: number, perTick: number) {
  heard = urls.map(() => new Float64Array(count));
  acting = new Uint8Array(urls.length);
  let next = 0;
  const tick = () => {
    for (const end = Math.min(urls.length, next + perTick); next < end; next++) connect(urls[next]!, next, count);
    if (next < urls.length) setTimeout(tick, CONNECT_TICK_MS);
  };
  tick();
}

port.onmessage = (event) => {
  const command = event.data;
  if (command.type === "open") {
    first = command.first;
    open(command.urls, command.count, command.perTick);
  } else if (command.type === "progress") {
    const heardAt = heard.filter((times) => times[command.index]! > 0).length;
    port.postMessage({ snapshotted: snapshotMs.length + closedCount, heard: heardAt + closedCount });
  } else if (command.type === "report") {
    port.postMessage({ heard, acting, snapshotMs, snapshotBytes, streamedBytes, closed: closedCount, lagMs });
  } else {
    for (const socket of sockets) socket.close();
    port.postMessage({ closed: true });
  }
};
