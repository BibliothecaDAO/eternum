import { createHash } from "node:crypto";
import { existsSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { rpcAt } from "../../../packages/value-ledger/src/rpc";
import { privateFile, readConfig } from "./config";
import { PAYOUT_WALLET_CHANGE_SECONDS } from "../../../packages/value-ledger/src/payout-wallet";
import { COSIGNER_WALLETS, readWalletRecords, type WalletRecord } from "./wallets";

const ALERT_STATE = "/var/lib/payout-cosigner/alerts.json";
export const BACKUP_SUCCEEDED = "/var/lib/shard-backup/succeeded";
const TWO_BACKUPS_MISSED_SECONDS = 2.5 * 3600;
/** Discord refuses a message over 2,000 characters. */
const MESSAGE_LIMIT = 2_000;
const HEADER = "Production payouts:";
/** A Realms ID with more accounts names this many and counts the rest, so one alert always fits one message. */
const ACCOUNTS_SHOWN = 3;

interface PayoutSnapshot {
  cosignerAnswers: boolean;
  ledgerPaused: boolean | null;
  wallets: WalletRecord[] | null;
  backedUp: boolean;
}
/** The owner's channel: named by a hash of its webhook, so the state never holds the address, and the ledger it hears. */
export interface Channel {
  id: string;
  ledger: string;
}
/** An alert owed to the channel. `wires` marks the first one each channel gets; its acceptance proves delivery. */
interface Alert {
  text: string;
  wires?: string;
}
interface Source {
  heard: string;
  silentSeconds: number;
  silent: (since: string) => string;
  back: (since: string) => string;
}
const SOURCES = {
  cosigner: {
    heard: "when the co-signer stops answering",
    silentSeconds: 3 * 60,
    silent: (since) =>
      `The co-signer has not answered on the box since ${since}. Withdrawals and prizes wait until it is back.`,
    back: (since) => `The co-signer answers again; it was silent from ${since}.`,
  },
  ledger: {
    heard: "when the ledger RPC cannot be read",
    silentSeconds: 10 * 60,
    silent: (since) =>
      `The box has not read the ledger RPC since ${since}. A pause would go unseen, and the co-signer signs nothing it cannot check.`,
    back: (since) => `The ledger RPC reads again; it was unreadable from ${since}.`,
  },
  wallets: {
    heard: "when the wallet history cannot be read",
    silentSeconds: 10 * 60,
    silent: (since) => `The box has not read its wallet history since ${since}. A held wallet change would go unseen.`,
    back: (since) => `The wallet history reads again; it was unreadable from ${since}.`,
  },
  backup: {
    heard: "when two hourly backups in a row fail",
    silentSeconds: 0,
    silent: () =>
      `The last two hourly backups did not succeed. The newest copy off the box is more than ${TWO_BACKUPS_MISSED_SECONDS / 3600} hours old.`,
    back: (since) => `The hourly backup succeeded; it was late from ${since}.`,
  },
} satisfies Record<string, Source>;
type SourceName = keyof typeof SOURCES;
const HEARD = [
  "when a wallet change is held",
  "when the ledger is paused",
  ...Object.values(SOURCES).map((source) => source.heard),
];
interface Silence {
  since: number;
  announced: boolean;
  steadySince?: number;
}
type Silences = Partial<Record<SourceName, Silence>>;
interface AlertState {
  held: Record<string, { wallet: string; since: number }>;
  ledgerPaused: boolean;
  silences: Silences;
  outbox: Alert[];
  wiredTo: string | null;
}
interface SilenceBeforeSources {
  cosignerSilentSince?: number | null;
  cosignerDownAnnounced?: boolean;
}
const QUIET: AlertState = {
  held: {},
  ledgerPaused: false,
  silences: {},
  outbox: [],
  wiredTo: null,
};

export const channelOf = (webhook: string, ledger: string): Channel => ({
  id: createHash("sha256")
    .update([webhook, ...HEARD].join("\n"))
    .digest("hex"),
  ledger,
});

function nextAlerts(previous: AlertState, snapshot: PayoutSnapshot, now: number, channel: Channel): AlertState {
  const wallets = walletChanges(previous.held, snapshot.wallets);
  const ledger = ledgerPause(previous.ledgerPaused, snapshot.ledgerPaused);
  const sources = sourceSilences(previous.silences, answering(snapshot), now);
  const owed = [
    ...wiring(previous, channel),
    ...[...wallets.lines, ...ledger.lines, ...sources.lines].map((text) => ({ text })),
  ];
  return {
    ...previous,
    held: wallets.held,
    ledgerPaused: ledger.paused,
    silences: sources.silences,
    outbox: [...previous.outbox, ...owed],
  };
}
const wiring = (state: AlertState, channel: Channel): Alert[] =>
  state.wiredTo === channel.id || state.outbox.some((alert) => alert.wires === channel.id)
    ? []
    : [
        {
          text:
            `Payout alerts are wired for ledger ${channel.ledger}. This channel hears ` +
            `${HEARD.join(", ")}, then again when each clears.`,
          wires: channel.id,
        },
      ];

/**
 * Reads the box and records what changed in the outbox, then sends the outbox in as many messages as Discord's limit
 * needs. Each message leaves the outbox only once Discord accepts it; a failure stops the round and the rest waits for
 * the next minute. Returns the alerts Discord accepted.
 */
export async function checkPayoutAlerts(
  read: (watchedRealmsIds: string[]) => Promise<PayoutSnapshot>,
  statePath: string,
  post: (content: string) => Promise<void>,
  now: number,
  channel: Channel,
) {
  const previous = readState(statePath);
  let state = nextAlerts(previous, await read(Object.keys(previous.held)), now, channel);
  writeState(statePath, state);
  const accepted: string[] = [];
  for (const batch of messages(state.outbox)) {
    await post(render(batch));
    state = {
      ...state,
      outbox: state.outbox.slice(batch.length),
      wiredTo: batch.find((alert) => alert.wires)?.wires ?? state.wiredTo,
    };
    writeState(statePath, state);
    accepted.push(...batch.map((alert) => alert.text));
  }
  return accepted;
}

export async function postToDiscord(webhook: string, content: string, network: typeof fetch = fetch) {
  let response: Response;
  try {
    response = await network(webhook, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    // The webhook URL is the channel's credential: no error carries it or the network library's text about it.
    throw new Error("discord_webhook_unreachable");
  }
  if (!response.ok) throw new Error(`discord_webhook_refused_${response.status}`);
}

/** The box as the co-signer sees it: its own loopback health, the ledger it signs for, and its wallet history. */
function readBox(config: { port: number; l2RpcUrl: string; ledgerAddress: string }, walletsPath: string) {
  return async (watchedRealmsIds: string[]): Promise<PayoutSnapshot> => {
    const [cosignerAnswers, ledgerPaused] = await Promise.all([
      cosignerHealthy(config.port),
      readLedgerPaused(config.l2RpcUrl, config.ledgerAddress),
    ]);
    const wallets = readWalletsOrNull(walletsPath, watchedRealmsIds);
    return {
      cosignerAnswers,
      ledgerPaused,
      wallets,
      backedUp: succeededWithin(BACKUP_SUCCEEDED, TWO_BACKUPS_MISSED_SECONDS),
    };
  };
}

function walletChanges(previous: AlertState["held"], records: WalletRecord[] | null) {
  if (!records) return { held: previous, lines: [] };
  const held: AlertState["held"] = {};
  const lines: string[] = [];
  for (const record of records) {
    const was = previous[record.realmsId];
    if (record.pending === null || record.since === null) {
      if (was) lines.push(holdEnded(record, was.wallet));
      continue;
    }
    held[record.realmsId] = { wallet: record.pending, since: record.since };
    if (!was || was.wallet !== record.pending || was.since !== record.since) lines.push(holdBegan(record));
  }
  // A watched ID the reader did not return has no newer record: it stays held rather than reading as cleared.
  for (const [realmsId, was] of Object.entries(previous))
    if (!records.some((record) => record.realmsId === realmsId)) held[realmsId] = was;
  return { held, lines };
}
const holdBegan = (record: WalletRecord) =>
  `Wallet change held: ${who(record)} asks to be paid at ${record.pending} instead of ${record.wallet}. ` +
  `Payouts to it wait until ${utc(record.since! + PAYOUT_WALLET_CHANGE_SECONDS)}. If the player didn't ask for this, pause the ledger before then.`;
const holdEnded = (record: WalletRecord, heldWallet: string) =>
  record.wallet === heldWallet
    ? `Wallet change accepted after ${PAYOUT_WALLET_CHANGE_SECONDS / 3600} h: ${who(record)} is now paid at ${record.wallet}.`
    : `Wallet change dropped: ${who(record)} is paid at its known wallet ${record.wallet} again.`;
const who = (record: WalletRecord) => `Realms ID ${record.realmsId}${accountsOf(record.accounts)}`;
function accountsOf(accounts: string[]) {
  if (!accounts.length) return "";
  const more = accounts.length - ACCOUNTS_SHOWN;
  return ` (account ${accounts.slice(0, ACCOUNTS_SHOWN).join(", ")}${more > 0 ? ` and ${more} more` : ""})`;
}

function ledgerPause(previous: boolean, paused: boolean | null) {
  if (paused === null || paused === previous) return { paused: previous, lines: [] };
  return {
    paused,
    lines: [
      paused
        ? "The ledger is paused. No payout goes out until the ledger admin unpauses it."
        : "The ledger is unpaused. Payouts resume.",
    ],
  };
}

const answering = (snapshot: PayoutSnapshot): Record<SourceName, boolean> => ({
  cosigner: snapshot.cosignerAnswers,
  ledger: snapshot.ledgerPaused !== null,
  wallets: snapshot.wallets !== null,
  backup: snapshot.backedUp,
});

function sourceSilences(previous: Silences, answers: Record<SourceName, boolean>, now: number) {
  const silences: Silences = {};
  const lines: string[] = [];
  for (const name of Object.keys(SOURCES) as SourceName[]) {
    const source: Source = SOURCES[name];
    const was = previous[name];
    if (answers[name]) {
      if (!was?.announced) continue;
      const steadySince = was.steadySince ?? now;
      if (now - steadySince >= source.silentSeconds) lines.push(source.back(utc(was.since)));
      else silences[name] = { ...was, steadySince };
      continue;
    }
    const since = was?.since ?? now;
    const announce = !was?.announced && now - since >= source.silentSeconds;
    if (announce) lines.push(source.silent(utc(since)));
    silences[name] = { since, announced: Boolean(was?.announced) || announce };
  }
  return { silences, lines };
}

/** The outbox in order, cut into runs of whole alerts that each fit one Discord message. */
function messages(outbox: Alert[]) {
  const batches: Alert[][] = [];
  for (const alert of outbox) {
    const last = batches.at(-1);
    if (last && render([...last, alert]).length <= MESSAGE_LIMIT) last.push(alert);
    else batches.push([alert]);
  }
  return batches;
}
const render = (alerts: Alert[]) => `${HEADER}\n${alerts.map((alert) => `- ${alert.text}`).join("\n")}`;
const utc = (seconds: number) => `${new Date(seconds * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

async function cosignerHealthy(port: number) {
  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`, {
      redirect: "manual",
      signal: AbortSignal.timeout(5_000),
    });
    return response.ok && ((await response.json()) as { service?: string }).service === "payout-cosigner";
  } catch {
    return false;
  }
}
async function readLedgerPaused(rpcUrl: string, ledgerAddress: string) {
  try {
    const row = await rpcAt(rpcUrl).callContract({
      contractAddress: ledgerAddress,
      entrypoint: "is_paused",
      calldata: [],
    });
    return row.length === 1 ? BigInt(row[0]!) !== 0n : null;
  } catch {
    return null;
  }
}
function readWalletsOrNull(path: string, realmsIds: string[]) {
  try {
    return readWalletRecords(path, realmsIds);
  } catch {
    return null;
  }
}

export function succeededWithin(path: string, seconds: number) {
  const succeeded = statSync(path, { throwIfNoEntry: false });
  return succeeded !== undefined && Date.now() - succeeded.mtimeMs < seconds * 1000;
}

export const channelWired = (statePath: string, channel: Channel) => readState(statePath).wiredTo === channel.id;

function readState(path: string): AlertState {
  if (!existsSync(path)) return QUIET;
  const stored = JSON.parse(privateFile(path)) as Partial<AlertState> & SilenceBeforeSources;
  const { cosignerSilentSince, cosignerDownAnnounced, ...state } = stored;
  const carried: Silences =
    typeof cosignerSilentSince === "number"
      ? { cosigner: { since: cosignerSilentSince, announced: cosignerDownAnnounced === true } }
      : {};
  return { ...QUIET, ...state, silences: { ...carried, ...state.silences } };
}
function writeState(path: string, state: AlertState) {
  const temporary = `${path}.tmp`;
  rmSync(temporary, { force: true });
  writeFileSync(temporary, JSON.stringify(state) + "\n", { mode: 0o600, flag: "wx" });
  renameSync(temporary, path);
}

async function runCheck(configPath: string, webhookPath: string) {
  const config = readConfig(configPath);
  const webhook = privateFile(webhookPath);
  const accepted = await checkPayoutAlerts(
    readBox(config, COSIGNER_WALLETS),
    ALERT_STATE,
    (content) => postToDiscord(webhook, content),
    Math.floor(Date.now() / 1000),
    channelOf(webhook, config.ledgerAddress),
  );
  if (accepted.length) console.log(JSON.stringify({ service: "payout-alerts", accepted: accepted.length }));
}

async function printWired(configPath: string) {
  const webhook = (await Bun.stdin.text()).trim();
  const channel = channelOf(webhook, readConfig(configPath).ledgerAddress);
  console.log(channelWired(ALERT_STATE, channel) ? "wired" : "unwired");
}

if (import.meta.main) {
  const [command, configPath, webhookPath] = process.argv.slice(2);
  if (command === "check" && configPath && webhookPath) await runCheck(configPath, webhookPath);
  else if (command === "wired" && configPath) await printWired(configPath);
  else throw new Error("usage: alerts.ts check CONFIG_FILE WEBHOOK_FILE | wired CONFIG_FILE < WEBHOOK");
}
