import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { createHash, X509Certificate } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { connect, createServer } from "node:net";
import { createServer as createTlsServer, type Server } from "node:tls";
import { homedir } from "node:os";
import { join } from "node:path";
import LAUNCH_ARGS from "../game/scripts/lib/browser-launch-args.json";

const BROWSERS = join(homedir(), ".cache/ms-playwright");
const LOCAL_NETWORK_FROM_PUBLIC_PAGES =
  "--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets";
const WAIT_MS = 30_000;
const usage = `usage: bun apps/herald-rs/play.ts [--box <ssh host>] [--herald-port <port on the box>] [--origin <client origin>] [-- <browser arguments>]
Opens the client at its deployed origin, muted, on a browser profile kept for that origin, with the games it lists read
from the Herald on the box's loopback port through an ssh tunnel: by default the Rust Herald on production, at the port
the box publishes it on. Writes still go to the chain as the client sends them. Closing the browser closes the tunnel.`;

interface Options {
  box: string;
  heraldPort: number;
  origin: string;
  browserArgs: string[];
}

function rustHeraldPort(box: string): number {
  const listed = spawnSync(
    "ssh",
    [
      box,
      "sudo",
      "-n",
      "docker",
      "ps",
      "--filter",
      "label=com.docker.compose.service=herald-rs",
      "--format",
      "{{.Ports}}",
    ],
    { encoding: "utf8" },
  );
  const binding = listed.stdout?.match(/:(\d+)->3003\/tcp/);
  if (listed.status !== 0 || !binding)
    throw new Error(`${box} runs no herald-rs container: ${listed.stderr || listed.stdout}`);
  return Number(binding[1]);
}

function readOptions(args: string[]): Options {
  const split = args.indexOf("--");
  const [own, browserArgs] = split < 0 ? [args, []] : [args.slice(0, split), args.slice(split + 1)];
  const options: Options = {
    box: "realms-production",
    heraldPort: 0,
    origin: "https://play.realms.party",
    browserArgs,
  };
  for (let index = 0; index < own.length; index += 2) {
    const [flag, value] = [own[index], own[index + 1]];
    if (value === undefined) throw new Error(usage);
    if (flag === "--box") options.box = value;
    else if (flag === "--herald-port") options.heraldPort = Number(value);
    else if (flag === "--origin") options.origin = new URL(value).origin;
    else throw new Error(usage);
  }
  return { ...options, heraldPort: options.heraldPort || rustHeraldPort(options.box) };
}

function directoryThrough(body: string, herald: string): string {
  const directory = JSON.parse(body) as { shard: { url: string } | null };
  if (directory.shard) directory.shard.url = herald;
  return JSON.stringify(directory);
}

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

async function until<T>(read: () => Promise<T | undefined> | T | undefined, what: string): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = await Promise.resolve(read()).catch(() => undefined);
    if (value !== undefined) return value;
    if (Date.now() - started > WAIT_MS) throw new Error(`${what} did not answer within ${WAIT_MS / 1000} s`);
    await Bun.sleep(250);
  }
}

function openTunnel(options: Options, port: number): ChildProcess {
  return spawn(
    "ssh",
    [
      "-o",
      "BatchMode=yes",
      "-o",
      "ExitOnForwardFailure=yes",
      "-N",
      "-L",
      `127.0.0.1:${port}:127.0.0.1:${options.heraldPort}`,
      options.box,
    ],
    { stdio: ["ignore", "inherit", "inherit"] },
  );
}

interface Certificate {
  cert: string;
  key: string;
  spki: string;
}

function localCertificate(profile: string): Certificate {
  const [cert, key] = [join(profile, "herald-cert.pem"), join(profile, "herald-key.pem")];
  if (!existsSync(cert) || !existsSync(key)) {
    const made = spawnSync(
      "openssl",
      ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "3650", "-subj", "/CN=127.0.0.1"].concat([
        "-addext",
        "subjectAltName=IP:127.0.0.1",
        "-keyout",
        `${key}.new`,
        "-out",
        `${cert}.new`,
      ]),
      { stdio: ["ignore", "ignore", "inherit"] },
    );
    if (made.status !== 0) throw new Error("openssl could not make the local Herald's certificate");
    renameSync(`${key}.new`, key);
    renameSync(`${cert}.new`, cert);
  }
  const publicKey = new X509Certificate(readFileSync(cert)).publicKey.export({ type: "spki", format: "der" });
  return {
    cert: readFileSync(cert, "utf8"),
    key: readFileSync(key, "utf8"),
    spki: createHash("sha256").update(publicKey).digest("base64"),
  };
}

async function openTlsFront(certificate: Certificate, port: number): Promise<Server> {
  const front = createTlsServer({ cert: certificate.cert, key: certificate.key }, (client) => {
    const upstream = connect(port, "127.0.0.1");
    const close = () => {
      client.destroy();
      upstream.destroy();
    };
    for (const end of [client, upstream]) end.on("error", close).on("close", close);
    client.pipe(upstream).pipe(client);
  });
  await new Promise<void>((resolve) => front.listen(0, "127.0.0.1", resolve));
  return front;
}

async function heraldHealth(herald: string, certificate: Certificate) {
  const response = await fetch(`${herald}/health`, { tls: { ca: certificate.cert } });
  return response.ok ? ((await response.json()) as { confirmed_block?: number }) : undefined;
}

function profileFor(origin: string): string {
  const state = process.env.XDG_STATE_HOME || join(homedir(), ".local/state");
  const profile = join(state, "realms-herald-play", new URL(origin).host);
  mkdirSync(profile, { recursive: true });
  return profile;
}

function chromeForTesting(): string {
  const installed = existsSync(BROWSERS) ? readdirSync(BROWSERS).filter((name) => /^chromium-\d+$/.test(name)) : [];
  const newest = installed.sort((left, right) => Number(left.split("-")[1]) - Number(right.split("-")[1])).at(-1);
  const chrome = newest && join(BROWSERS, newest, "chrome-linux64/chrome");
  if (!chrome || !existsSync(chrome))
    throw new Error(`no Chrome for Testing under ${BROWSERS}: run pnpm --dir apps/game exec agent-browser install`);
  return chrome;
}

function openBrowser(options: Options, profile: string, certificate: Certificate): ChildProcess {
  return spawn(
    chromeForTesting(),
    [
      `--user-data-dir=${profile}`,
      "--remote-debugging-port=0",
      "--no-first-run",
      "--no-default-browser-check",
      ...LAUNCH_ARGS.every,
      ...LAUNCH_ARGS.gpu,
      LOCAL_NETWORK_FROM_PUBLIC_PAGES,
      `--ignore-certificate-errors-spki-list=${certificate.spki}`,
      ...options.browserArgs,
    ],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
}

const devToolsPortFile = (profile: string) => join(profile, "DevToolsActivePort");

function devToolsAddress(profile: string): string | undefined {
  const file = devToolsPortFile(profile);
  if (!existsSync(file)) return undefined;
  const [port, path] = readFileSync(file, "utf8").trim().split("\n");
  return port && path ? `ws://127.0.0.1:${port}${path}` : undefined;
}

async function readDirectoryThroughTunnel(address: string, options: Options, herald: string) {
  const socket = new WebSocket(address);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = () => reject(new Error(`the browser's DevTools at ${address} refused the connection`));
  });
  let nextId = 0;
  const replies = new Map<number, (message: { result?: unknown; error?: { message: string } }) => void>();
  const send = <T>(method: string, params: object = {}, sessionId?: string) =>
    new Promise<T>((resolve, reject) => {
      const id = ++nextId;
      replies.set(id, (reply) =>
        reply.error ? reject(new Error(`${method}: ${reply.error.message}`)) : resolve(reply.result as T),
      );
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  const pattern = { urlPattern: `${options.origin}/api/directory*`, requestStage: "Response" };
  const answer = async (
    sessionId: string,
    paused: {
      requestId: string;
      request: { url: string };
      responseStatusCode?: number;
      responseHeaders?: { name: string; value: string }[];
    },
  ) => {
    const isListing = new URL(paused.request.url).pathname === "/api/directory" && paused.responseStatusCode === 200;
    if (!isListing) return await send("Fetch.continueRequest", { requestId: paused.requestId }, sessionId);
    const { body, base64Encoded } = await send<{ body: string; base64Encoded: boolean }>(
      "Fetch.getResponseBody",
      { requestId: paused.requestId },
      sessionId,
    );
    const listing = directoryThrough(base64Encoded ? Buffer.from(body, "base64").toString("utf8") : body, herald);
    const headers = (paused.responseHeaders ?? []).filter(({ name }) => !/^content-(length|encoding)$/i.test(name));
    await send(
      "Fetch.fulfillRequest",
      {
        requestId: paused.requestId,
        responseCode: 200,
        responseHeaders: headers,
        body: Buffer.from(listing).toString("base64"),
      },
      sessionId,
    );
  };
  let opened = false;
  const watchPage = async (sessionId: string) => {
    await send("Network.enable", {}, sessionId);
    await send("Network.setBypassServiceWorker", { bypass: true }, sessionId);
    await send("Fetch.enable", { patterns: [pattern] }, sessionId);
    await send("Runtime.runIfWaitingForDebugger", {}, sessionId);
    if (opened) return;
    opened = true;
    await send("Page.navigate", { url: options.origin }, sessionId);
  };
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(String(data));
    if (message.id) return replies.get(message.id)?.(message);
    if (message.method === "Target.attachedToTarget") {
      const { sessionId, targetInfo } = message.params;
      if (targetInfo.type === "page") void watchPage(sessionId).catch(console.error);
      else void send("Runtime.runIfWaitingForDebugger", {}, sessionId).catch(() => {});
    }
    if (message.method === "Fetch.requestPaused") void answer(message.sessionId, message.params).catch(console.error);
  };
  await send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  const { targetInfos } = await send<{ targetInfos: { targetId: string; type: string; attached: boolean }[] }>(
    "Target.getTargets",
  );
  for (const { targetId } of targetInfos.filter(({ type, attached }) => type === "page" && !attached))
    await send("Target.attachToTarget", { targetId, flatten: true });
}

async function play(options: Options) {
  const profile = profileFor(options.origin);
  const certificate = localCertificate(profile);
  const port = await freePort();
  const tunnel = openTunnel(options, port);
  const front = await openTlsFront(certificate, port);
  const herald = `https://127.0.0.1:${(front.address() as { port: number }).port}`;
  let browser: ChildProcess | undefined;
  const stop = () => {
    browser?.kill();
    front.close();
    tunnel.kill();
  };
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, stop);
  tunnel.on("exit", () => browser?.kill());
  try {
    const where = `the Herald on ${options.box}:${options.heraldPort}`;
    const health = await until(() => heraldHealth(herald, certificate), where);
    console.log(`${where} at block ${health.confirmed_block}, tunnelled to ${herald}`);
    rmSync(devToolsPortFile(profile), { force: true });
    browser = openBrowser(options, profile, certificate);
    const address = await until(() => devToolsAddress(profile), "the browser's DevTools");
    await readDirectoryThroughTunnel(address, options, herald);
    console.log(`${options.origin} reads its games from ${herald}; close the browser to close the tunnel`);
    await new Promise((resolve) => browser!.once("exit", resolve));
  } finally {
    stop();
  }
}

if (import.meta.main)
  try {
    await play(readOptions(process.argv.slice(2)));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
