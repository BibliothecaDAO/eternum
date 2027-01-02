import { revokeGameAccess } from "./game-access";
import { WALLET_SENDS_PER_DAY } from "@realms-world/identity";
import {
  callsMatch,
  guardianAloneSignature,
  isEscapeStanding,
  NO_ESCAPE,
  passkeySigner,
  passkeySignerGuid,
  WALLET_RECOVERY,
  walletEscapeOf,
  isRecoveryStanding,
} from "@realms-world/identity/wallet";
import type { AskedCall, WalletEscape } from "@realms-world/identity/wallet";
import { RpcError } from "starknet";
import type { ProviderInterface } from "starknet";

import { ownerOf, WALLET_COLUMN_NAMES, walletDeploymentOf } from "./default-wallets";
import type { DefaultWalletRow } from "./default-wallets";
import { PaymasterRefusedError, walletExecutionOf } from "./paymaster";
import type { Paymaster } from "./paymaster";
import { coSignerOf, withCurrentCoSigner, type CoSignerServices } from "./wallet-co-signer";
import { queueRecoveryPushes, recoveryNoticeId } from "./wallet-recovery-push";

/**
 * A lost passkey's recovery of a default wallet, on the Ready 0.5 account's own owner escape: the guardian starts it,
 * naming the new passkey; the account holds it 7 days, during which the passkey that owns the wallet can cancel it; the
 * guardian then finishes it and the new passkey owns the wallet. Starting takes the account's emailed code
 * (default-wallet-plugin.ts); finishing runs on the minute cron (worker.ts).
 *
 * One recovery per account at a time: its attempt is reserved in `wallet_recoveries` before anything is built, and the
 * row keeps the new passkey (which the chain stores only as a GUID) and the escape's execution (nonce, time window),
 * so the cron can prove what happened to it. The guardian signs only the exact escape call naming that passkey, and the
 * cron finishes only an escape whose new owner is that passkey.
 */

/** The step was proven never sent (nothing signed, or the guardian or the paymaster refused it); its attempt is released. */
export class RecoveryNotSentError extends Error {}

/** The account has used today's sponsored recovery steps: the step waits for the next UTC day. */
export class SponsoredStepsSpentError extends Error {
  constructor() {
    super("sponsored_steps_spent");
  }
}

/** A recovery is already under way on this wallet, on chain or not settled yet: another waits for it to end. */
export class RecoveryUnderWayError extends Error {
  constructor() {
    super("recovery_under_way");
  }
}

export interface RecoveryServices {
  db: D1Database;
  /** Every recovery step is sponsored: the wallet takes it only as its single call, so it cannot pay a fee call. */
  paymaster: Paymaster;
  guardian: CoSignerServices["guardian"];
  isCoSigner: CoSignerServices["isCoSigner"];
  /** The environment chain's id, as a hex felt. */
  chainId: string;
  isDeployed(address: string): Promise<boolean>;
  readEscape(address: string): Promise<WalletEscape>;
  /** Everything an attempt is settled by, read at one block (readAttemptState). */
  readAttemptState(address: string, newOwner: ReturnType<typeof ownerOf>, nonce: string): Promise<AttemptState>;
  /** Whether a submitted transaction succeeded, once it is included. */
  succeeded(transactionHash: string): Promise<boolean>;
}

/** A recovery attempt as `wallet_recoveries` keeps it, with the wallet it is for. */
interface RecoveryAttempt extends DefaultWalletRow {
  attempt: string;
  new_credential_id: string;
  new_public_key_x: string;
  started_at: number;
  nonce: string | null;
  execute_before: number | null;
}

/** An attempt with no execution recorded after this long never had one signed: the request that made it ended. */
const UNSIGNED_MS = 10 * 60 * 1000;

/** The wallet's owner escape on chain; an undeployed wallet has none. */
export const readWalletEscape = async (provider: ProviderInterface, address: string): Promise<WalletEscape> => {
  try {
    return walletEscapeOf(
      await provider.callContract({ contractAddress: address, entrypoint: "get_escape_and_status" }, "latest"),
    );
  } catch (error) {
    if (error instanceof RpcError && error.isType("CONTRACT_NOT_FOUND")) return NO_ESCAPE;
    throw error;
  }
};

/**
 * What the chain says of an attempt, all at one identified block: the wallet's escape, whether the new passkey owns it,
 * whether the attempt's nonce is spent, and the block's time. One block, so no answer is older than another: an escape
 * landing between two reads cannot read as "no escape, nonce spent" (a cancel). A wallet the chain proves absent
 * (never deployed) has none of these; any other read failure throws, and the attempt is kept.
 */
export interface AttemptState {
  escape: WalletEscape;
  newOwnerOwns: boolean;
  nonceSpent: boolean;
  /** The block's time, Unix seconds. */
  time: number;
}

export const readAttemptState = async (
  provider: ProviderInterface,
  address: string,
  newOwner: ReturnType<typeof ownerOf>,
  nonce: string,
): Promise<AttemptState> => {
  const block = (await provider.getBlockWithTxHashes("latest")) as { block_number: number; timestamp: number };
  const read = (entrypoint: string, calldata: string[] = []) =>
    provider.callContract({ contractAddress: address, entrypoint, calldata }, block.block_number);
  try {
    const [escape, owns, valid] = await Promise.all([
      read("get_escape_and_status"),
      read("is_owner", passkeySigner(newOwner)),
      read("is_valid_outside_execution_nonce", [nonce]),
    ]);
    return {
      escape: walletEscapeOf(escape),
      newOwnerOwns: BigInt(owns[0] ?? "0") === 1n,
      nonceSpent: BigInt(valid[0] ?? "1") === 0n,
      time: block.timestamp,
    };
  } catch (error) {
    if (!(error instanceof RpcError && error.isType("CONTRACT_NOT_FOUND"))) throw error;
    return {
      escape: NO_ESCAPE,
      newOwnerOwns: false,
      nonceSpent: false,
      time: block.timestamp,
    };
  }
};

/**
 * Starts the recovery: once no escape stands and `spendCode` has spent the account's emailed code, one attempt is
 * reserved (a second is refused while one is unsettled), the paymaster builds the escape, which must be exactly the call
 * naming the new passkey, its execution and the account's email notice are recorded together, and only then does the
 * guardian sign it alone and the paymaster submit it, sponsored. A step proven unsent releases the attempt and its notice; a lost
 * answer keeps both, for the cron to settle from the chain.
 */
export const startRecovery = async (
  services: Omit<RecoveryServices, "readAttemptState" | "succeeded">,
  row: DefaultWalletRow,
  passkey: { credentialId: string; publicKeyX: string },
  email: string,
  spendCode: () => Promise<void>,
): Promise<string> => {
  const escape = await services.readEscape(row.address);
  if (isEscapeStanding(escape)) throw new RecoveryUnderWayError();
  if ((await freeSponsoredSteps(services.db, row.realms_id, "recovery")) < 1) throw new SponsoredStepsSpentError();
  await spendCode();
  const attempt = crypto.randomUUID();
  if (!(await reserveAttempt(services.db, row.realms_id, attempt, passkey))) throw new RecoveryUnderWayError();
  const notSent = async (error: unknown) => {
    await releaseAttempt(services.db, row.realms_id, attempt);
    return new RecoveryNotSentError(error instanceof Error ? error.message : String(error));
  };
  const deployment = await deploymentIfNeeded(services, row);
  const built = await buildExactly(services, row, escapeStart(row, passkey.publicKeyX), deployment).catch(
    async (error: unknown) => {
      throw await notSent(error);
    },
  );
  if (!(await countSponsoredStep(services.db, row.realms_id, built.execution.nonce, "recovery"))) {
    await releaseAttempt(services.db, row.realms_id, attempt);
    throw new SponsoredStepsSpentError();
  }
  await recordExecution(services.db, row, attempt, built.execution, email);
  const signature = await services.guardian
    .signWalletExecution(services.chainId, row.address, built.execution, await coSignerOf(services, row))
    .catch(async (error: unknown) => {
      throw await notSent(error);
    });
  try {
    const transactionHash = await services.paymaster.execute(
      row.address,
      built.typedData,
      guardianAloneSignature(signature),
      deployment,
      "sponsor",
    );
    await services.db
      .prepare(`UPDATE wallet_recoveries SET transaction_hash = ? WHERE realms_id = ? AND attempt = ?`)
      .bind(transactionHash, row.realms_id, attempt)
      .run();
    return transactionHash;
  } catch (error) {
    if (error instanceof PaymasterRefusedError) throw await notSent(error);
    throw error;
  }
};

/**
 * The cron's pass over every recovery attempt, each settled only from the chain's evidence: a ready escape whose new
 * owner is the saved passkey is finished and the passkey adopted; one naming another owner is never finished (it is
 * reported, and the owner can cancel it); the new passkey already owning the wallet is adopted (a finish whose adoption
 * was cut short); an attempt is forgotten once it provably never ran (no execution signed, or its nonce unspent past its
 * window), ran and was canceled (nonce spent, no escape), or expired. Safe to run again at any point.
 */
export const finishRecoveries = async (services: RecoveryServices, now = Date.now()) => {
  const { results } = await services.db
    .prepare(
      `SELECT ${WALLET_COLUMN_NAMES.map((column) => `d.${column}`).join(", ")},
         r.attempt, r.credential_id AS new_credential_id, r.public_key_x AS new_public_key_x,
         r.started_at, r.nonce, r.execute_before
       FROM wallet_recoveries r JOIN default_wallets d ON d.realms_id = r.realms_id`,
    )
    .all<RecoveryAttempt>();
  for (const attempt of results) {
    try {
      await settleAttempt(services, attempt, now);
    } catch (error) {
      console.error("wallet_recovery_settle_failed", {
        realmsId: attempt.realms_id,
        error: error instanceof Error ? error.message : error,
      });
    }
  }
};

const settleAttempt = async (services: RecoveryServices, attempt: RecoveryAttempt, now: number) => {
  if (attempt.nonce === null) {
    // The guardian signs only after the execution is recorded: none recorded means none was ever sent.
    if (now - attempt.started_at > UNSIGNED_MS) await settle(services.db, attempt, null);
    return;
  }
  const newOwner = { ...ownerOf(attempt), publicKeyX: attempt.new_public_key_x };
  const adopt = { credentialId: attempt.new_credential_id, publicKeyX: attempt.new_public_key_x };
  const state = await services.readAttemptState(attempt.address, newOwner, attempt.nonce);
  if (isRecoveryStanding(state.escape)) {
    if (state.escape.newOwner !== passkeySignerGuid(newOwner)) {
      console.error("wallet_recovery_target_mismatch", {
        realmsId: attempt.realms_id,
        escapeOwner: state.escape.newOwner,
      });
      return;
    }
    if (state.escape.status === "waiting") return;
    if (await services.succeeded(await finishEscape(services, attempt))) await settle(services.db, attempt, adopt);
    return;
  }
  if (state.newOwnerOwns) return settle(services.db, attempt, adopt);
  if (isProvenOver(state, attempt.execute_before)) await settle(services.db, attempt, null);
};

/**
 * With no escape of its own standing at that block, the attempt is over only on evidence about its own execution: it
 * ran (nonce spent: started, then canceled or expired) or never can (the block is past its window, nonce unspent). An
 * expired escape alone proves nothing of this attempt: it may be an older one, with this start still to land.
 */
const isProvenOver = (state: AttemptState, executeBefore: number | null) =>
  state.nonceSpent || (executeBefore !== null && state.time >= executeBefore);

/**
 * The escape's finish: the exact call, the guardian alone, sponsored, on one of the day's sponsored steps; with none
 * left it waits for the next pass (the escape stays ready for 7 days).
 */
const finishEscape = async (services: RecoveryServices, recorded: DefaultWalletRow) => {
  const row = await withCurrentCoSigner(services, recorded);
  const finish: AskedCall = { contractAddress: row.address, entrypoint: WALLET_RECOVERY.finish, calldata: [] };
  const built = await buildExactly(services, row, finish, null);
  if (!(await countSponsoredStep(services.db, row.realms_id, built.execution.nonce, "recovery")))
    throw new SponsoredStepsSpentError();
  const signature = await services.guardian.signWalletExecution(
    services.chainId,
    row.address,
    built.execution,
    await coSignerOf(services, row),
  );
  return services.paymaster.execute(row.address, built.typedData, guardianAloneSignature(signature), null, "sponsor");
};

/** `trigger_escape_owner(Signer::Webauthn(new passkey))` on the wallet itself. */
const escapeStart = (row: DefaultWalletRow, publicKeyX: string): AskedCall => ({
  contractAddress: row.address,
  entrypoint: WALLET_RECOVERY.start,
  calldata: passkeySigner({ ...ownerOf(row), publicKeyX }),
});

const deploymentIfNeeded = async (
  services: Pick<RecoveryServices, "isDeployed" | "guardian">,
  row: DefaultWalletRow,
) => ((await services.isDeployed(row.address)) ? null : walletDeploymentOf(row, await services.guardian.publicKey()));

/**
 * The paymaster's sponsored build of one recovery call, accepted only when it is that exact call and nothing after it
 * (callsMatch with no fee, the rule a send is checked by): the guardian, a recovery step's only signer, never signs
 * what a paymaster substituted.
 */
const buildExactly = async (
  services: Pick<RecoveryServices, "paymaster" | "chainId">,
  row: DefaultWalletRow,
  call: AskedCall,
  deployment: ReturnType<typeof walletDeploymentOf> | null,
) => {
  const { typedData } = await services.paymaster.build(
    row.address,
    [{ contractAddress: call.contractAddress, entrypoint: call.entrypoint, calldata: [...call.calldata] }],
    deployment,
    "sponsor",
  );
  const execution = walletExecutionOf(typedData, services.chainId);
  if (!execution || !callsMatch(execution.calls, [call], null)) throw new Error("paymaster_built_another_call");
  return { typedData, execution };
};

export type SponsoredKind = "recovery" | "send" | "replacement" | "backup";

const SPONSORED_PER_DAY = { recovery: 2, send: WALLET_SENDS_PER_DAY, replacement: 2, backup: 3 } satisfies Record<
  SponsoredKind,
  number
>;

const today = () => new Date().toISOString().slice(0, 10);

/** The account's sponsored steps still free today: a step checks there is room before anything it costs is spent. */
export const freeSponsoredSteps = async (db: D1Database, realmsId: string, kind: SponsoredKind) => {
  const taken = await db
    .prepare(`SELECT COUNT(*) AS steps FROM sponsored_executions WHERE realms_id = ? AND day = ? AND kind = ?`)
    .bind(realmsId, today(), kind)
    .first<{ steps: number }>();
  return SPONSORED_PER_DAY[kind] - (taken?.steps ?? 0);
};

export const countSponsoredStep = async (
  db: D1Database,
  realmsId: string,
  nonce: string,
  kind: SponsoredKind,
  leaving = 0,
) => {
  const [, counted] = await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO sponsored_executions (realms_id, nonce, day, kind)
         SELECT ?1, ?2, ?3, ?5
         WHERE (SELECT COUNT(*) FROM sponsored_executions WHERE realms_id = ?1 AND day = ?3 AND kind = ?5) < ?4`,
      )
      .bind(realmsId, nonce, today(), SPONSORED_PER_DAY[kind] - leaving, kind),
    db.prepare(`SELECT 1 AS held FROM sponsored_executions WHERE realms_id = ? AND nonce = ?`).bind(realmsId, nonce),
  ]);
  return counted?.results.length === 1;
};

/** One attempt per account: reserved only while none is unsettled. */
const reserveAttempt = async (
  db: D1Database,
  realmsId: string,
  attempt: string,
  passkey: { credentialId: string; publicKeyX: string },
) =>
  (
    await db
      .prepare(
        `INSERT OR IGNORE INTO wallet_recoveries (realms_id, attempt, credential_id, public_key_x, started_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .bind(realmsId, attempt, passkey.credentialId, passkey.publicKeyX, Date.now())
      .run()
  ).meta.changes === 1;

/**
 * The escape's execution (its nonce and window, to prove later whether it ran) and the account's email notice, kept
 * together before anything is signed; the notice's id is the attempt, so it is delivered once whatever happens next.
 */
const recordExecution = (
  db: D1Database,
  row: DefaultWalletRow,
  attempt: string,
  execution: { nonce: string; executeBefore: string },
  email: string,
) =>
  db.batch([
    db
      .prepare(`UPDATE wallet_recoveries SET nonce = ?, execute_before = ? WHERE realms_id = ? AND attempt = ?`)
      .bind(execution.nonce, Number(BigInt(execution.executeBefore)), row.realms_id, attempt),
    db
      .prepare(`INSERT OR IGNORE INTO wallet_change_notices (id, email, address, kind) VALUES (?, ?, ?, 'recovery')`)
      .bind(attempt, email, row.address),
    queueRecoveryPushes(db, row.realms_id, attempt, "recovery"),
  ]);

/** This attempt, proven unsent: it and its notice go; any other attempt is untouched. */
const releaseAttempt = (db: D1Database, realmsId: string, attempt: string) =>
  db.batch(forgetAttempt(db, realmsId, attempt));

const tellRecovered = (db: D1Database, { attempt, realms_id, address }: RecoveryAttempt) => [
  db
    .prepare(
      `INSERT OR IGNORE INTO wallet_change_notices (id, email, address, kind)
       SELECT ?1, "email", ?2, 'recovered' FROM "user" WHERE "realmsId" = ?3
         AND EXISTS (SELECT 1 FROM wallet_recoveries WHERE realms_id = ?3 AND attempt = ?4)`,
    )
    .bind(recoveryNoticeId(attempt, "recovered"), address, realms_id, attempt),
  queueRecoveryPushes(db, realms_id, attempt, "recovered"),
];

const forgetAttempt = (db: D1Database, realmsId: string, attempt: string) => [
  db.prepare(`DELETE FROM wallet_recoveries WHERE realms_id = ? AND attempt = ?`).bind(realmsId, attempt),
  db.prepare(`DELETE FROM wallet_change_notices WHERE id = ?`).bind(attempt),
  db.prepare(`DELETE FROM wallet_recovery_pushes WHERE attempt = ?`).bind(attempt),
];

/** The attempt ended: the wallet's owner becomes the new passkey when it won, and the attempt is forgotten. */
const settle = (
  db: D1Database,
  attempt: RecoveryAttempt,
  adopted: { credentialId: string; publicKeyX: string } | null,
) =>
  db.batch([
    ...(adopted
      ? [
          db
            .prepare(`UPDATE default_wallets SET credential_id = ?, public_key_x = ? WHERE realms_id = ?`)
            .bind(adopted.credentialId, adopted.publicKeyX, attempt.realms_id),
          ...revokeGameAccess(db, attempt.realms_id),
          ...tellRecovered(db, attempt),
        ]
      : []),
    ...forgetAttempt(db, attempt.realms_id, attempt.attempt),
  ]);
