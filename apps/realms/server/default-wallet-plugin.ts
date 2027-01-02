import { gameRpId } from "@realms-world/identity";
import { FRESH_SIGN_IN_MS } from "./game-access";
import { CONVERT_CALLS_PER_SELL, CONVERT_MAX_SELLS } from "@realms-world/chain";
import { SIGN_IN_CODE_LENGTH } from "@realms-world/identity";
import { Effect } from "effect";
import {
  callsMatch,
  coSignerReplacement,
  defaultWalletDeployment,
  defaultWalletSignature,
  passkeyPublicKeyX,
} from "@realms-world/identity/wallet";
import type { AuthContext, BetterAuthPlugin, Session, User } from "better-auth";
import { APIError, createAuthEndpoint, getSessionFromCtx, sessionMiddleware } from "better-auth/api";
import { hash } from "starknet";
import { z } from "zod";

import { readDefaultWallet, walletDeploymentOf } from "./default-wallets";
import type { DefaultWalletRow } from "./default-wallets";
import { PaymasterRefusedError, SponsoredFeeTooHighError, walletExecutionOf } from "./paymaster";
import { isWalletConvert, type WalletCall } from "./wallet-convert";
import type { BuiltExecution, GasPayer, Paymaster } from "./paymaster";
import type { WalletExecution } from "@realms-world/guardian";
import {
  backupChangeOf,
  isBackupProven,
  queueBackupNotice,
  refusalOfBackup,
  type BackupChange,
  type BackupServices,
} from "./wallet-backup";
import { claimCancel, isCancel, isSignedByOwner, recordCancel, recoveringWallet, releaseCancel } from "./wallet-cancel";
import { coSignerOf, pendingReplacement, withCurrentCoSigner, type CoSignerServices } from "./wallet-co-signer";
import { changeWallet, deliverWalletNotices, linkFirstWallet, spendSignInCode } from "./wallet-changes";
import type { SendWalletNotice } from "./wallet-changes";
import {
  freeSponsoredSteps,
  RecoveryNotSentError,
  RecoveryUnderWayError,
  countSponsoredStep,
  SponsoredStepsSpentError,
  startRecovery,
  type SponsoredKind,
} from "./wallet-recovery";
import type { WalletEscape } from "@realms-world/identity/wallet";

interface DefaultWalletOptions {
  /** The app's origin: passkeys are made on it, and the wallet's signer names it. */
  origin: string;
  /** The environment chain's id, as a hex felt. */
  chainId: string;
  db: D1Database;
  guardian: CoSignerServices["guardian"];
  isCoSigner: CoSignerServices["isCoSigner"];
  /** Sends pay their own fee through it; recovery steps need its sponsor key, refused loudly without one. */
  paymaster: Paymaster;
  sponsoredTokens: readonly string[];
  isDeployed(address: string): Promise<boolean>;
  readEscape(address: string): Promise<WalletEscape>;
  readBackup: BackupServices["readBackup"];
  backupPage: BackupServices["backupPage"];
  checkCode(context: AuthContext, email: string, otp: string): Promise<unknown>;
  sendNotice: SendWalletNotice;
}

const base64Url = z.string().regex(/^[A-Za-z0-9_-]+$/);
const Passkey = z.object({ credentialId: base64Url.max(1400), publicKey: base64Url.max(200) }).strict();
const EmailCode = z.string().length(SIGN_IN_CODE_LENGTH).regex(/^\d+$/);
const CreateBody = z.object({ passkey: Passkey.optional(), otp: EmailCode.optional() }).strict();
const RecoveryBody = z.object({ passkey: Passkey, otp: EmailCode }).strict();
const Felt = z.string().regex(/^0x[0-9a-fA-F]{1,64}$/);
const BuildBody = z
  .object({
    calls: z
      .object({ contractAddress: Felt, entrypoint: z.string().min(1).max(64), calldata: Felt.array().max(64) })
      .strict()
      .array()
      .min(1)
      .max(CONVERT_MAX_SELLS * CONVERT_CALLS_PER_SELL),
  })
  .strict();
type AskedCalls = z.infer<typeof BuildBody>["calls"];
const ExecuteBody = z
  .object({
    typedData: z.record(z.string(), z.unknown()),
    ownerSignature: Felt.array().max(400),
    backupProof: z
      .string()
      .regex(/^0x[0-9a-fA-F]{130}$/)
      .optional(),
  })
  .strict();

interface SignedInContext {
  context: AuthContext & { session: { session: Session; user: User & { realmsId?: string } } };
}

/** The default wallet as the client needs it to sign: its address and the passkey that owns it now. */
const viewOf = (row: DefaultWalletRow) => ({
  address: row.address,
  credentialId: row.credential_id,
  publicKeyX: row.public_key_x,
  origin: row.origin,
  rpId: row.rp_id,
});

const TRANSFER_SELECTOR = BigInt(hash.getSelectorFromName("transfer"));

interface WalletStep {
  kind: SponsoredKind | null;
  leaving?: number;
  backup?: BackupChange;
}

const payerOf = (step: SponsoredKind | null): GasPayer => (step ? "sponsor" : "wallet");

export const defaultWallet = (options: DefaultWalletOptions) => {
  const { origin } = new URL(options.origin);

  const realmsIdOf = (ctx: SignedInContext) => {
    const id = ctx.context.session.user.realmsId;
    if (!id) throw new APIError("INTERNAL_SERVER_ERROR", { message: "account_identity_missing" });
    return id;
  };
  const requireWallet = async (ctx: SignedInContext) => {
    const row = await readDefaultWallet(options.db, realmsIdOf(ctx));
    if (!row) throw new APIError("NOT_FOUND", { message: "NO_DEFAULT_WALLET" });
    return withCurrentCoSigner(options, row);
  };
  /** A sponsored step needs our key; without it the step is refused, loudly, before anything is spent. */
  const requireSponsor = (step: SponsoredKind | null) => {
    if (step === null || options.paymaster.canSponsor) return;
    console.error("default_wallet_sponsor_unavailable");
    throw new APIError("SERVICE_UNAVAILABLE", { message: SPONSOR_REFUSALS[step].unavailable });
  };
  const pendingDeployment = async (row: DefaultWalletRow) =>
    (await options.isDeployed(row.address)) ? null : walletDeploymentOf(row, await options.guardian.publicKey());

  /**
   * The account's wallet: the one it made before, or the one this passkey would make, with the row that records it. A
   * row is written only with the payout link (linkAsPayout), so a passkey refused there leaves nothing behind for a
   * later link to pick up.
   */
  const walletFor = async (realmsId: string, passkey: z.infer<typeof Passkey> | undefined) => {
    const existing = await readDefaultWallet(options.db, realmsId);
    if (existing) return { row: existing, record: [] };
    if (!passkey) throw new APIError("BAD_REQUEST", { message: "PASSKEY_REQUIRED" });
    const rpId = gameRpId(origin);
    const pending =
      rpId &&
      (await options.db
        .prepare(
          "SELECT key_x FROM game_credentials WHERE realms_id=? AND rp=? AND credential=? AND revoked=0 AND pending_until>?",
        )
        .bind(realmsId, rpId, passkey.credentialId, Date.now())
        .first<{ key_x: string }>());
    if (!pending || !rpId || pending.key_x !== publicKeyXOf(passkey.publicKey))
      throw new APIError("BAD_REQUEST", { message: "PASSKEY_INVALID" });
    const owner = { origin, rpId, publicKeyX: pending.key_x };
    const replacement = await options.guardian.replacementKey();
    const { address } = defaultWalletDeployment(owner, replacement ?? (await options.guardian.publicKey()), realmsId);
    const row: DefaultWalletRow = {
      realms_id: realmsId,
      address,
      deploy_key_x: owner.publicKeyX,
      credential_id: passkey.credentialId,
      public_key_x: owner.publicKeyX,
      origin,
      rp_id: rpId,
      deploy_guardian_key: replacement,
      guardian_key: replacement,
    };
    return {
      row,
      record: [
        recordWallet(row),
        options.db
          .prepare(
            `UPDATE game_credentials SET pending_until=NULL
      WHERE realms_id=?1 AND rp=?2 AND credential=?3 AND revoked=0 AND EXISTS
      (SELECT 1 FROM default_wallets WHERE realms_id=?1 AND credential_id=?3)`,
          )
          .bind(realmsId, rpId, row.credential_id),
      ],
    };
  };
  /** The wallet's row, kept only once the account's payout wallet is this address, in the same transaction. */
  const recordWallet = (row: DefaultWalletRow) =>
    options.db
      .prepare(
        `INSERT INTO default_wallets (realms_id, address, deploy_key_x, credential_id, public_key_x, origin, rp_id, created_at, deploy_guardian_key, guardian_key)
         SELECT ?1, ?2, ?3, (SELECT credential FROM game_credentials WHERE realms_id=?1 AND credential=?4 AND rp=?7 AND revoked=0 AND pending_until>?8), ?5, ?6, ?7, ?8, ?9, ?10 WHERE EXISTS (SELECT 1 FROM "user" WHERE "realmsId" = ?1 AND address = ?2)`,
      )
      .bind(
        row.realms_id,
        row.address,
        row.deploy_key_x,
        row.credential_id,
        row.public_key_x,
        row.origin,
        row.rp_id,
        Date.now(),
        row.deploy_guardian_key,
        row.guardian_key,
      );

  /**
   * The wallet as the account's payout wallet, its row with it: a first wallet on a fresh sign-in, else with an emailed
   * code, as any other wallet change takes (wallet-changes.ts).
   */
  const linkAsPayout = async (
    ctx: SignedInContext,
    address: string,
    otp: string | undefined,
    record: D1PreparedStatement[],
  ) => {
    const { user, session } = ctx.context.session;
    if ((user as { address?: string | null }).address === address) return;
    if (otp) return changeWallet(options, ctx.context, user, address, otp, record);
    if (Date.now() - new Date(session.createdAt).getTime() > FRESH_SIGN_IN_MS)
      throw new APIError("FORBIDDEN", { message: "CODE_REQUIRED" });
    await linkFirstWallet(options, user, address, record);
  };

  const sponsoredTokens = new Set(options.sponsoredTokens.map(BigInt));
  const isReplacement = async (row: DefaultWalletRow, calls: WalletCall[]) => {
    const pending = await pendingReplacement(options, row);
    return pending !== null && callsMatch(calls, [coSignerReplacement(row.address, pending.from, pending.to)], null);
  };
  const stepOf = async (row: DefaultWalletRow, calls: WalletCall[]): Promise<WalletStep> => {
    const [only, ...others] = calls;
    const single = only !== undefined && others.length === 0;
    if (!calls.some((call) => BigInt(call.to) === BigInt(row.address)))
      return (single && BigInt(only.selector) === TRANSFER_SELECTOR && sponsoredTokens.has(BigInt(only.to))) ||
        isWalletConvert(calls, sponsoredTokens)
        ? { kind: "send" }
        : { kind: null };
    if (await isReplacement(row, calls)) return { kind: "replacement" };
    const backup = await backupChangeOf(options, row, calls);
    if (backup) return { kind: "backup", backup, leaving: backup.kind === "backup-added" ? 1 : 0 };
    throw new APIError("FORBIDDEN", { message: "WALLET_SELF_CALL" });
  };

  /** The account's signature: the owner's passkey, then the guardian's co-signature over the same execution. */
  const cosigned = async (
    row: DefaultWalletRow,
    execution: NonNullable<ReturnType<typeof walletExecutionOf>>,
    ownerSignature: string[],
    backup: string | undefined,
  ) => {
    const publicKey = await coSignerOf(options, row);
    return defaultWalletSignature(ownerSignature, {
      publicKey,
      ...(await options.guardian.signWalletExecution(options.chainId, row.address, execution, publicKey, backup)),
    });
  };

  const requirePasskey = (row: DefaultWalletRow, execution: WalletExecution, ownerSignature: string[]) => {
    if (!isSignedByOwner(row, options.chainId, execution, ownerSignature))
      throw new APIError("FORBIDDEN", { message: "NOT_SIGNED_BY_PASSKEY" });
  };

  const submit = async (
    row: DefaultWalletRow,
    typedData: BuiltExecution,
    execution: WalletExecution,
    ownerSignature: string[],
    payer: GasPayer,
    backup?: string,
  ) => {
    const signature = await cosigned(row, execution, ownerSignature, backup).catch((error: unknown) => {
      throw refused("default_wallet_cosign_failed", error);
    });
    try {
      const deployment = await pendingDeployment(row);
      return await options.paymaster.execute(row.address, typedData, signature, deployment, payer);
    } catch (error) {
      if (!(error instanceof PaymasterRefusedError)) throw uncertain(error);
      throw refused("default_wallet_execute_refused", error);
    }
  };

  const buildSend = async (ctx: SignedInContext, asked: AskedCalls, calls: WalletCall[]) => {
    const row = await requireWallet(ctx);
    const { kind, leaving = 0, backup } = await stepOf(row, calls);
    requireSponsor(kind);
    if (backup) await requireBackupAllowed(row, backup);
    if (kind && (await freeSponsoredSteps(options.db, row.realms_id, kind)) <= leaving) throw stepsSpent(kind);
    return options.paymaster.build(row.address, asked, await pendingDeployment(row), payerOf(kind));
  };

  const requireBackupAllowed = async (row: DefaultWalletRow, { kind }: BackupChange) => {
    const refusal = kind === "backup-added" ? await refusalOfBackup(options, row) : null;
    if (refusal) throw new APIError("CONFLICT", { message: refusal });
  };

  const requireBackupProven = async (row: DefaultWalletRow, { kind, backup }: BackupChange, proof?: string) => {
    if (kind === "backup-added" && !(await isBackupProven(row, backup, proof)))
      throw new APIError("FORBIDDEN", { message: "BACKUP_NOT_PROVEN" });
  };

  const sendSigned = async (ctx: SignedInContext, execution: WalletExecution, body: z.infer<typeof ExecuteBody>) => {
    const row = await requireWallet(ctx);
    const { kind, leaving, backup } = await stepOf(row, execution.calls);
    requirePasskey(row, execution, body.ownerSignature);
    requireSponsor(kind);
    if (backup) {
      await requireBackupAllowed(row, backup);
      await requireBackupProven(row, backup, body.backupProof);
    }
    if (kind && !(await countSponsoredStep(options.db, row.realms_id, execution.nonce, kind, leaving)))
      throw stepsSpent(kind);
    const typedData = body.typedData as unknown as BuiltExecution;
    const send = () => submit(row, typedData, execution, body.ownerSignature, payerOf(kind), backup?.backup);
    return backup ? sendWithNotice(ctx, row, backup, execution.nonce, send) : send();
  };

  const sendWithNotice = async (
    ctx: SignedInContext,
    row: DefaultWalletRow,
    change: BackupChange,
    nonce: string,
    send: () => Promise<string>,
  ) => {
    const drop = await queueBackupNotice(options.db, row, change, ctx.context.session.user.email, nonce);
    const transactionHash = await send().catch(async (error: unknown) => {
      if (!isUncertain(error)) await drop();
      throw error;
    });
    await Effect.runPromise(deliverWalletNotices(options.db, options.sendNotice));
    return transactionHash;
  };

  const readStanding = async (recorded: DefaultWalletRow) => {
    const row = await withCurrentCoSigner(options, recorded);
    const [backup, escape, coSignerReplacement, coSigned, deployed] = await Promise.all([
      options.readBackup(row.address),
      options.readEscape(row.address),
      pendingReplacement(options, row),
      coSignerOf(options, row).then((key) => options.isCoSigner(row.address, key)),
      options.isDeployed(row.address),
    ]);
    return { backup, backupPage: options.backupPage, escape, coSignerReplacement, takenOver: deployed && !coSigned };
  };

  const recoveringWalletOf = async (address: string, signed?: (row: DefaultWalletRow) => boolean) => {
    const row = await recoveringWallet(options, address, signed).catch((error: unknown) => {
      throw refused("wallet_cancel_read_failed", error);
    });
    if (!row) throw new APIError("FORBIDDEN", { message: "CANCEL_REFUSED" });
    requireSponsor("recovery");
    return withCurrentCoSigner(options, row);
  };

  const buildCancel = async (calls: AskedCalls) => {
    const row = await recoveringWalletOf(calls[0]!.contractAddress);
    return options.paymaster.build(row.address, calls, null, "sponsor");
  };

  const sendCancel = async (typedData: BuiltExecution, execution: WalletExecution, ownerSignature: string[]) => {
    const row = await recoveringWalletOf(execution.calls[0]!.to, (wallet) =>
      isSignedByOwner(wallet, options.chainId, execution, ownerSignature),
    );
    const claim = await claimCancel(options.db, row.realms_id, execution.nonce);
    if (claim.kind === "sent") return claim.transactionHash;
    if (claim.kind === "sending") throw uncertain(new Error("wallet_cancel_already_sending"));
    try {
      const transactionHash = await submit(row, typedData, execution, ownerSignature, "sponsor");
      await recordCancel(options.db, row.realms_id, execution.nonce, transactionHash);
      return transactionHash;
    } catch (error) {
      await releaseCancel(options.db, row.realms_id, execution.nonce);
      throw error;
    }
  };

  return {
    id: "default-wallet",
    endpoints: {
      readDefaultWallet: createAuthEndpoint(
        "/wallet/default",
        { method: "GET", use: [sessionMiddleware] },
        async (ctx) => {
          const row = await readDefaultWallet(options.db, realmsIdOf(ctx));
          return ctx.json({ wallet: row ? viewOf(row) : null });
        },
      ),
      readDefaultWalletStanding: createAuthEndpoint(
        "/wallet/default/standing",
        { method: "GET", use: [sessionMiddleware] },
        async (ctx) => {
          const row = await readDefaultWallet(options.db, realmsIdOf(ctx));
          if (!row) throw new APIError("NOT_FOUND", { message: "NO_DEFAULT_WALLET" });
          try {
            return ctx.json(await readStanding(row));
          } catch (error) {
            console.error("default_wallet_standing_unread", { error: error instanceof Error ? error.message : error });
            throw new APIError("SERVICE_UNAVAILABLE", { message: "WALLET_STANDING_UNREAD" });
          }
        },
      ),
      createDefaultWallet: createAuthEndpoint(
        "/wallet/default",
        { method: "POST", body: CreateBody, use: [sessionMiddleware] },
        async (ctx) => {
          const { row, record } = await walletFor(realmsIdOf(ctx), ctx.body.passkey);
          await linkAsPayout(ctx, row.address, ctx.body.otp, record);
          return ctx.json({ wallet: viewOf(row) });
        },
      ),
      buildDefaultWalletCall: createAuthEndpoint(
        "/wallet/default/build",
        { method: "POST", body: BuildBody },
        async (ctx) => {
          const calls = ctx.body.calls.map((call) => ({
            to: call.contractAddress,
            selector: hash.getSelectorFromName(call.entrypoint),
            calldata: call.calldata,
          }));
          try {
            return ctx.json(
              isCancel(calls)
                ? await buildCancel(ctx.body.calls)
                : await buildSend(await signedIn(ctx), ctx.body.calls, calls),
            );
          } catch (error) {
            if (error instanceof SponsoredFeeTooHighError)
              throw new APIError("BAD_REQUEST", { message: "SEND_TOO_COSTLY" });
            if (error instanceof PaymasterRefusedError) throw refused("default_wallet_build_refused", error);
            throw error;
          }
        },
      ),
      executeDefaultWalletCall: createAuthEndpoint(
        "/wallet/default/execute",
        { method: "POST", body: ExecuteBody },
        async (ctx) => {
          const typedData = ctx.body.typedData as unknown as BuiltExecution;
          const execution = walletExecutionOf(typedData, options.chainId);
          if (!execution) throw new APIError("BAD_REQUEST", { message: "NOT_AN_OUTSIDE_EXECUTION" });
          if (isCancel(execution.calls))
            return ctx.json({ transactionHash: await sendCancel(typedData, execution, ctx.body.ownerSignature) });
          return ctx.json({ transactionHash: await sendSigned(await signedIn(ctx), execution, ctx.body) });
        },
      ),
      startWalletRecovery: createAuthEndpoint(
        "/wallet/default/recovery",
        { method: "POST", body: RecoveryBody, use: [sessionMiddleware] },
        async (ctx) => {
          const row = await requireWallet(ctx);
          requireSponsor("recovery");
          const passkey = {
            credentialId: ctx.body.passkey.credentialId,
            publicKeyX: publicKeyXOf(ctx.body.passkey.publicKey),
          };
          const { user } = ctx.context.session;
          const spendCode = () => spendSignInCode(options, ctx.context, user, ctx.body.otp);
          try {
            const transactionHash = await startRecovery(options, row, passkey, user.email, spendCode);
            await Effect.runPromise(deliverWalletNotices(options.db, options.sendNotice));
            return ctx.json({ transactionHash });
          } catch (error) {
            if (error instanceof RecoveryUnderWayError)
              throw new APIError("CONFLICT", { message: "RECOVERY_UNDER_WAY" });
            if (error instanceof SponsoredStepsSpentError) throw stepsSpent("recovery");
            if (error instanceof APIError) throw error;
            if (error instanceof RecoveryNotSentError) throw refused("wallet_recovery_start_refused", error);
            throw uncertain(error);
          }
        },
      ),
    },
  } satisfies BetterAuthPlugin;
};

const signedIn = async (ctx: Parameters<typeof getSessionFromCtx>[0]): Promise<SignedInContext> => {
  const session = await getSessionFromCtx(ctx);
  if (!session) throw new APIError("UNAUTHORIZED", { message: "Unauthorized" });
  return ctx as unknown as SignedInContext;
};

const publicKeyXOf = (spki: string): string => {
  try {
    return passkeyPublicKeyX(
      Uint8Array.from(atob(spki.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0)),
    );
  } catch {
    throw new APIError("BAD_REQUEST", { message: "PASSKEY_INVALID" });
  }
};

const SPONSOR_REFUSALS = {
  recovery: { unavailable: "SPONSOR_UNAVAILABLE", spent: "SPONSOR_CAP_REACHED" },
  send: { unavailable: "SEND_UNAVAILABLE", spent: "SEND_CAP_REACHED" },
  replacement: { unavailable: "SPONSOR_UNAVAILABLE", spent: "SPONSOR_CAP_REACHED" },
  backup: { unavailable: "SPONSOR_UNAVAILABLE", spent: "SPONSOR_CAP_REACHED" },
} satisfies Record<SponsoredKind, { unavailable: string; spent: string }>;

const stepsSpent = (step: SponsoredKind) =>
  new APIError("TOO_MANY_REQUESTS", { message: SPONSOR_REFUSALS[step].spent });

/** This request was refused by the paymaster (or the guardian), so it reached nothing; a sponsored step stays counted. */
const refused = (event: string, error: unknown) => {
  console.error(event, { error: error instanceof Error ? error.message : error });
  return new APIError("BAD_GATEWAY", { message: "PAYMASTER_REFUSED" });
};

/**
 * Perhaps sent: the paymaster's answer was lost. The caller keeps the same signed execution: resubmitted, its nonce
 * lets it run at most once, and the wallet's `is_valid_outside_execution_nonce` tells whether it ran.
 */
const uncertain = (error: unknown) => {
  console.error("default_wallet_execute_uncertain", { error: error instanceof Error ? error.message : error });
  return new APIError("SERVICE_UNAVAILABLE", { message: SEND_UNCERTAIN });
};

const SEND_UNCERTAIN = "SEND_UNCERTAIN";
const isUncertain = (error: unknown) => error instanceof APIError && error.body?.message === SEND_UNCERTAIN;
