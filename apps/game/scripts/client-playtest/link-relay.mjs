import net from "node:net";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

const WORKER_ROLE = "link-relay";
const ECH_OUTER_NAME = "cloudflare-ech.com";

export async function startLinkRelay(origin) {
  const worker = new Worker(new URL(import.meta.url), { workerData: { role: WORKER_ROLE, origin } });
  const { port } = await new Promise((ready, failed) => {
    worker.once("message", ready);
    worker.once("error", failed);
  });
  return {
    chromeArgs: [`--host-resolver-rules=MAP *.${siteOf(origin)} 127.0.0.1:${port}`, "--disable-quic"],
    deadenOpenLinks: () =>
      new Promise((deadened) => {
        worker.once("message", deadened);
        worker.postMessage("deaden");
      }),
    close: () => worker.terminate(),
  };
}

async function runWorker({ origin }) {
  const site = { domain: siteOf(origin), front: new URL(origin).hostname };
  const links = new Set();
  const server = net.createServer((client) => admit(client, site, links));
  await new Promise((listening) => server.listen(0, "127.0.0.1", listening));
  parentPort.on("message", () => parentPort.postMessage(deadenAll(links)));
  parentPort.postMessage({ port: server.address().port });
}

export function siteOf(baseUrl) {
  return new URL(baseUrl).hostname.split(".").slice(1).join(".");
}

function upstreamHostOf(host, { domain, front }) {
  if (host === ECH_OUTER_NAME) return front;
  return host === domain || host?.endsWith(`.${domain}`) ? host : null;
}

function admit(client, site, links) {
  let hello = Buffer.alloc(0);
  const readHello = (chunk) => {
    hello = Buffer.concat([hello, chunk]);
    if (hello.length < 5 || hello.length < 5 + hello.readUInt16BE(3)) return;
    client.off("data", readHello);
    const host = upstreamHostOf(serverNameOf(hello), site);
    if (!host) return void client.destroy();
    join({ client, upstream: net.connect(443, host), dead: false }, hello, links);
  };
  client.on("data", readHello);
  client.on("error", () => client.destroy());
}

function join(link, hello, links) {
  const { client, upstream } = link;
  links.add(link);
  upstream.write(hello);
  client.on("data", (chunk) => link.dead || upstream.write(chunk));
  upstream.on("data", (chunk) => link.dead || client.write(chunk));
  const clientGone = () => {
    links.delete(link);
    upstream.destroy();
  };
  const upstreamGone = () => {
    if (link.dead) return;
    links.delete(link);
    client.destroy();
  };
  client.on("close", clientGone);
  client.on("error", clientGone);
  upstream.on("close", upstreamGone);
  upstream.on("error", upstreamGone);
}

function deadenAll(links) {
  for (const link of links) link.dead = true;
  return links.size;
}

export function serverNameOf(hello) {
  try {
    let at = 5 + 4 + 2 + 32;
    at += 1 + hello[at];
    at += 2 + hello.readUInt16BE(at);
    at += 1 + hello[at];
    const end = at + 2 + hello.readUInt16BE(at);
    at += 2;
    while (at + 4 <= end) {
      const type = hello.readUInt16BE(at);
      const length = hello.readUInt16BE(at + 2);
      if (type === 0) return hello.toString("utf8", at + 9, at + 9 + hello.readUInt16BE(at + 7));
      at += 4 + length;
    }
  } catch {
    return null;
  }
  return null;
}

if (!isMainThread && workerData?.role === WORKER_ROLE) runWorker(workerData);
