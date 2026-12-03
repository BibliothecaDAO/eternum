import net from "node:net";

export async function startLinkRelay(domain) {
  const links = new Set();
  const server = net.createServer((client) => admit(client, domain, links));
  await new Promise((listening) => server.listen(0, "127.0.0.1", listening));
  const { port } = server.address();
  return {
    chromeArgs: [`--host-resolver-rules=MAP *.${domain} 127.0.0.1:${port}`, "--disable-quic"],
    deadenOpenLinks: () => deadenAll(links),
    close: () => closeAll(server, links),
  };
}

export function siteOf(baseUrl) {
  return new URL(baseUrl).hostname.split(".").slice(1).join(".");
}

function admit(client, domain, links) {
  let hello = Buffer.alloc(0);
  const readHello = (chunk) => {
    hello = Buffer.concat([hello, chunk]);
    if (hello.length < 5 || hello.length < 5 + hello.readUInt16BE(3)) return;
    client.off("data", readHello);
    const host = serverNameOf(hello);
    if (host !== domain && !host?.endsWith(`.${domain}`)) return void client.destroy();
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

function closeAll(server, links) {
  for (const { client, upstream } of links) {
    client.destroy();
    upstream.destroy();
  }
  return new Promise((closed) => server.close(closed));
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
