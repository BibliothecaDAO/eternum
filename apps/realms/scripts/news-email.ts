import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import sharp from "sharp";
import environments from "../../../deploy/first/environments.json";
import type { Secrets } from "../../../deploy/first/platform";
import { PrivateStore } from "../../../deploy/first/private-store";
import type { Inputs } from "../../../deploy/first/settings";
import { sendEmail, type Email } from "../../../packages/notifications/src/email";
import type { EmailArt } from "../../../packages/notifications/src/email-art.gen";
import { newsEmail, type Line } from "../../../packages/notifications/src/player-emails";
import { newsEmailOptOutLink } from "../server/news-email-opt-out";

const USAGE =
  "usage: news-email.ts render <dir> | test <address> | count | send, each with --copy <dir> [--env dev]. The copy folder holds copy.json, its images, and codes.json for test and send.";

type CopyLine =
  | string
  | { parts: (string | { text: string; link: string })[] }
  | { image: string; alt: string }
  | { label: string; slots: string[] }
  | { button: string; link: string };

interface Copy {
  campaign: string;
  audience: { wallets: string };
  subject: string;
  preheader: string;
  art: EmailArt;
  lines: CopyLine[];
}

const TARGETS = {
  production: { ...addressesOf("production"), store: ".realms-production" },
  dev: { ...addressesOf("dev"), store: ".realms-dev" },
} as const;
type Target = (typeof TARGETS)[keyof typeof TARGETS];
type Row = Record<string, unknown>;

function addressesOf(name: keyof typeof environments) {
  const environment = environments[name];
  return { app: environment.origin, wranglerEnv: environment.worker };
}

const NAME = /^[a-z0-9-]{1,40}$/;

function loadCopy(dir: string): Copy {
  const copy = JSON.parse(readFileSync(join(dir, "copy.json"), "utf8")) as Copy;
  if (!NAME.test(copy.campaign)) throw new Error("copy.json: campaign is [a-z0-9-]");
  return copy;
}

function loadCodes(dir: string): Record<string, string> {
  const file = join(dir, "codes.json");
  if (!existsSync(file)) throw new Error("codes.json is missing: a test carries the real codes");
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
}

async function linesOf(copy: Copy, dir: string, codes: Record<string, string>, required: boolean): Promise<Line[]> {
  return Promise.all(
    copy.lines.map(async (line): Promise<Line> => {
      if (typeof line === "string" || "parts" in line || "button" in line) return line;
      if ("image" in line) return { image: await inlineImage(dir, line.image), alt: line.alt };
      return { label: line.label, codes: line.slots.map((slot) => codeFor(codes, slot, required)) };
    }),
  );
}

const codeFor = (codes: Record<string, string>, slot: string, required: boolean) => {
  const code = codes[slot];
  if (code) return code;
  if (required) throw new Error(`codes.json has no code for slot ${slot}`);
  return `[${slot}]`;
};

async function inlineImage(dir: string, file: string) {
  const jpeg = await sharp(readFileSync(join(dir, file)))
    .resize({ width: 1040, withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
  const id = file.replace(/\.[^.]+$/, "").replace(/[^a-z0-9-]/gi, "-");
  return { id, filename: `${id}.jpg`, content: btoa(Array.from(jpeg, (byte) => String.fromCharCode(byte)).join("")) };
}

function buildEmail(copy: Copy, lines: Line[], reader: { to: string; app: string; optOut: string }, mark = "") {
  return newsEmail({
    to: reader.to,
    appUrl: reader.app,
    optOut: reader.optOut,
    subject: `${mark}${copy.subject}`,
    preheader: copy.preheader,
    art: copy.art,
    lines,
  });
}

function d1(target: Target, query: string): Row[] {
  if (query.includes(";")) throw new Error("refused: one statement at a time");
  const { cloudflareToken } = privateRecord<Inputs>(target, "inputs.json");
  const run = spawnSync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", "DB", "--remote", "--env", target.wranglerEnv, "--json", "--command", query],
    {
      cwd: new URL("..", import.meta.url).pathname,
      env: { ...process.env, CLOUDFLARE_API_TOKEN: cloudflareToken },
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  if (run.status !== 0) throw new Error(wranglerFailure(run.status, `${run.stderr}\n${run.stdout}`));
  return JSON.parse(run.stdout)[0].results as Row[];
}

function wranglerFailure(status: number | null, output: string): string {
  const named = output.match(/no such (?:table|column): [A-Za-z_][\w.]*|\bSQLITE_[A-Z_]+\b|\bD1_[A-Z_]+\b/);
  return `wrangler exit ${status}${named ? `: ${named[0]}` : ""}`;
}

function privateRecord<T>(target: Target, name: string): T {
  const store = new PrivateStore(`${process.env.HOME}/${target.store}`, new URL("../../..", import.meta.url).pathname);
  const record = store.read<T>(name);
  if (!record) throw new Error(`${target.store}/${name} is missing`);
  return record;
}

const optOutLinkOf = (target: Target, realmsId: string) =>
  newsEmailOptOutLink(target.app, privateRecord<Secrets>(target, "secrets.json").auth, realmsId);
const resendKey = (target: Target) => privateRecord<Inputs>(target, "inputs.json").resend;

const address = (value: string) => `0x${BigInt(value).toString(16)}`;

function walletsOf(copy: Copy): Set<string> {
  const [header, ...rows] = readFileSync(copy.audience.wallets, "utf8").trim().split("\n");
  const column = header!.split("\t").indexOf("wallet_address");
  if (column < 0) throw new Error("the audience file has no wallet_address column");
  return new Set(rows.map((row) => address(row.split("\t")[column]!)));
}

function audienceOf(target: Target, copy: Copy) {
  const wallets = walletsOf(copy);
  const sent = `EXISTS (SELECT 1 FROM news_email_sends t WHERE t.campaign = '${copy.campaign}' AND t.realmsId = u.realmsId)`;
  const accounts = new Map<string, Row>();
  for (const row of d1(
    target,
    `SELECT a.address, u.realmsId, u.email, u.emailVerified AS verified, u.newsEmailOptOutAt IS NOT NULL AS optedOut, ${sent} AS alreadySent FROM realms_accounts a JOIN "user" u ON u.realmsId = a.realmsId`,
  ))
    if (wallets.has(address(String(row.address)))) accounts.set(String(row.realmsId), row);
  return { wallets: wallets.size, accounts: accounts.size, rows: [...accounts.values()] };
}

async function render(dir: string, copyDir: string, copy: Copy) {
  const lines = await linesOf(copy, copyDir, {}, false);
  const optOut = await newsEmailOptOutLink(TARGETS.production.app, "render-only", "0x0");
  const email = buildEmail(copy, lines, { to: "player@example.com", app: TARGETS.production.app, optOut });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "email.html"), inlinedHtml(email));
  writeFileSync(join(dir, "email.txt"), `Subject: ${email.subject}\n\n${email.text}\n`);
  const kb = Math.round(email.images!.reduce((total, image) => total + (image.content.length * 3) / 4, 0) / 1024);
  console.log(JSON.stringify({ wrote: dir, imagesKb: kb, htmlKb: Math.round(email.html!.length / 1024) }));
}

const inlinedHtml = (email: Email) =>
  email.images!.reduce(
    (html, image) => html.replaceAll(`cid:${image.id}`, `data:image/jpeg;base64,${image.content}`),
    email.html!,
  );

async function test(target: Target, to: string, copyDir: string, copy: Copy) {
  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(to)) throw new Error("test needs one email address");
  const account = d1(target, `SELECT realmsId, newsEmailOptOutAt FROM "user" WHERE email = '${to}'`)[0];
  if (!account) throw new Error("no account signs in with that address in this environment");
  if (account.newsEmailOptOutAt != null) throw new Error("that account stopped news emails");
  const lines = await linesOf(copy, copyDir, loadCodes(copyDir), true);
  const optOut = await optOutLinkOf(target, String(account.realmsId));
  const email = buildEmail(copy, lines, { to, app: target.app, optOut }, "[TEST] ");
  const response = await sendEmail(resendKey(target), email);
  const body = (await response.json().catch(() => ({}))) as Row;
  console.log(JSON.stringify({ status: response.status, id: body.id ?? null, sentAt: new Date().toISOString() }));
  if (!response.ok) process.exitCode = 1;
}

function count(target: Target, copy: Copy) {
  const { wallets, accounts, rows } = audienceOf(target, copy);
  const tally = (test: (row: Row) => boolean) => rows.filter(test).length;
  console.log(
    JSON.stringify({
      campaign: copy.campaign,
      wallets,
      accounts,
      verified: tally((row) => Boolean(row.verified)),
      optedOut: tally((row) => Boolean(row.optedOut)),
      alreadySent: tally((row) => Boolean(row.alreadySent)),
      toSend: tally(isDue),
    }),
  );
}

const isDue = (row: Row) => Boolean(row.verified) && !row.optedOut && !row.alreadySent;

const sendRecord = {
  reserve: (campaign: string, realmsId: string, now: number) =>
    `INSERT INTO news_email_sends (campaign, realmsId, variant, status, reserved_at) SELECT '${campaign}', realmsId, 'all', 'reserved', ${now} FROM "user" WHERE realmsId = '${realmsId}' AND newsEmailOptOutAt IS NULL ON CONFLICT DO NOTHING RETURNING realmsId`,
  markSent: (campaign: string, realmsId: string, id: unknown, now: number) =>
    `UPDATE news_email_sends SET status = 'sent', resend_id = ${typeof id === "string" && /^[0-9a-f-]+$/i.test(id) ? `'${id}'` : "NULL"}, sent_at = ${now} WHERE campaign = '${campaign}' AND realmsId = '${realmsId}'`,
  release: (campaign: string, realmsId: string) =>
    `DELETE FROM news_email_sends WHERE campaign = '${campaign}' AND realmsId = '${realmsId}' AND status = 'reserved'`,
};

async function send(target: Target, copyDir: string, copy: Copy) {
  const lines = await linesOf(copy, copyDir, loadCodes(copyDir), true);
  const due = audienceOf(target, copy).rows.filter(isDue);
  const counts = { due: due.length, sent: 0, taken: 0, refused: 0, unknown: 0 };
  for (const row of due) {
    const realmsId = String(row.realmsId);
    if (!/^0x[0-9a-f]+$/i.test(realmsId)) continue;
    if (!d1(target, sendRecord.reserve(copy.campaign, realmsId, Date.now())).length) {
      counts.taken++;
      continue;
    }
    const email = {
      ...buildEmail(copy, lines, {
        to: String(row.email),
        app: target.app,
        optOut: await optOutLinkOf(target, realmsId),
      }),
      idempotencyKey: `${copy.campaign}:${realmsId}`,
    };
    const response = await sendEmail(resendKey(target), email).catch(() => null);
    if (!response) counts.unknown++;
    else if (response.ok) {
      const body = (await response.json().catch(() => ({}))) as Row;
      d1(target, sendRecord.markSent(copy.campaign, realmsId, body.id, Date.now()));
      counts.sent++;
    } else {
      d1(target, sendRecord.release(copy.campaign, realmsId));
      counts.refused++;
    }
    await sleep(600);
  }
  console.log(JSON.stringify({ campaign: copy.campaign, ...counts }));
  if (counts.refused || counts.unknown) process.exitCode = 1;
}

const args = process.argv.slice(2);
const valueOf = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const target = valueOf("--env") ? TARGETS[valueOf("--env") as keyof typeof TARGETS] : TARGETS.production;
const copyDir = valueOf("--copy");
const [mode, argument] = args;
if (!target || !copyDir) throw new Error(USAGE);
const copy = loadCopy(copyDir);
if (mode === "render" && argument) await render(argument, copyDir, copy);
else if (mode === "test" && argument) await test(target, argument, copyDir, copy);
else if (mode === "count") count(target, copy);
else if (mode === "send") await send(target, copyDir, copy);
else throw new Error(USAGE);
