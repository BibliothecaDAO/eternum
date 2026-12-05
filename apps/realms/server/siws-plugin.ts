import type { AuthContext, BetterAuthPlugin, Session, User } from "better-auth";
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { z } from "zod";

import {
  normalizeStarknetAddress,
  parseSiwsTypedData,
  walletLinkStatement,
  SIGN_IN_CODE_LENGTH,
} from "@realms-world/identity";

import { readAccountWallets } from "./linked-wallet";
import { changeWallet, isFreshSignIn, linkFirstWallet, type SendWalletNotice } from "./wallet-changes";
import { authorizeSiwsNonce, SiwsVerificationError } from "./siws-verification";
import { WalletNotDeployedError, type VerifyWalletSignature } from "./wallet-signature";

interface SiwsPluginOptions {
  chainId: import("@realms-world/identity").IdentityChainId;
  /** The app's origin: a signed message must name its host. */
  origin: string;
  verifySignature: VerifyWalletSignature;
  db: D1Database;
  checkCode(context: AuthContext, email: string, otp: string): Promise<unknown>;
  sendNotice: SendWalletNotice;
}

const SiwsProof = z.object({
  message: z.string(),
  signature: z.string().array(),
  address: z.string(),
  deployment: z
    .object({
      classHash: z.string().min(1).max(80),
      salt: z.string().min(1).max(80),
      constructorCalldata: z.string().min(1).max(80).array().max(8),
    })
    .strict()
    .optional(),
});

const NONCE_LIFETIME_MS = 15 * 60 * 1000;

/** An endpoint behind the session middleware: it knows who is signed in. */
type SignedInContext = { context: AuthContext & { session: { session: Session; user: User & { realmsId?: string } } } };

const EmailCode = z.string().length(SIGN_IN_CODE_LENGTH).regex(/^\d+$/);
const realmsIdOf = (ctx: SignedInContext) => {
  const id = ctx.context.session.user.realmsId;
  if (!id) throw new APIError("INTERNAL_SERVER_ERROR", { message: "account_identity_missing" });
  return id;
};

const unauthorized = (reason: string) => new APIError("UNAUTHORIZED", { message: `Unauthorized: ${reason}` });

/**
 * A wallet is linked to a Realms account, never a way to sign in: players sign in with a provider or an emailed code. An
 * account has one wallet at a time and a wallet one account at a time; the unique `address` column is the race-proof
 * truth. Linking a new wallet replaces the account's current one in one update, and unlinking frees it for another
 * account.
 */
export const siws = (options: SiwsPluginOptions) => {
  const expectedHost = new URL(options.origin).host;

  /** The normalized wallet address a proof speaks for; the nonce is consumed only after the signature verifies. */
  const verifyProof = async (ctx: SignedInContext, proof: z.infer<typeof SiwsProof>): Promise<string> => {
    const owner = normalizeStarknetAddress(proof.address);
    const message = parseSiwsTypedData(proof.message);
    if (message.message.statement !== walletLinkStatement(realmsIdOf(ctx)))
      throw unauthorized("Realms account mismatch");
    const nonce = await ctx.context.internalAdapter.findVerificationValue(`siws_${realmsIdOf(ctx)}_${owner}`);
    if (!nonce || new Date() > nonce.expiresAt) throw unauthorized("Invalid or expired nonce");
    if (nonce.value !== message.message.nonce) throw unauthorized("Nonce mismatch");
    if (normalizeStarknetAddress(message.message.address) !== owner) throw unauthorized("Address mismatch");
    if (message.domain.name !== expectedHost) throw unauthorized(`Domain mismatch (signed=${message.domain.name})`);
    if (message.domain.chainId !== options.chainId) throw unauthorized("Unsupported network");
    try {
      await authorizeSiwsNonce({
        verifySignature: () => options.verifySignature(message, proof.signature, proof.address, proof.deployment),
        consumeNonce: async () =>
          (await ctx.context.adapter.deleteMany({
            model: "verification",
            where: [
              { field: "id", value: nonce.id },
              { field: "expiresAt", operator: "gt", value: new Date() },
            ],
          })) === 1,
      });
    } catch (error) {
      if (error instanceof WalletNotDeployedError)
        throw new APIError("BAD_REQUEST", { code: "WALLET_NOT_DEPLOYED", message: "WALLET_NOT_DEPLOYED" });
      if (error instanceof SiwsVerificationError) throw unauthorized(error.message);
      throw unauthorized("Something went wrong. Please try again later.");
    }
    return owner;
  };

  const refuseWalletOfAnotherAccount = async (ctx: SignedInContext, owner: string) => {
    const holder = await options.db
      .prepare(`SELECT "id" FROM "user" WHERE ("address" = ?1 OR "starknetWallet" = ?1) AND "id" != ?2 LIMIT 1`)
      .bind(owner, ctx.context.session.user.id)
      .first();
    if (holder) throw new APIError("CONFLICT", { message: "WALLET_LINKED_ELSEWHERE" });
  };

  const keepStarknetWallet = (userId: string, owner: string, asPayout: boolean) =>
    options.db
      .prepare(`UPDATE "user" SET "starknetWallet" = ?1 WHERE "id" = ?2 AND (?3 = 0 OR "address" = ?1)`)
      .bind(owner, userId, asPayout ? 1 : 0);

  const linkProvenWallet = async (ctx: SignedInContext, owner: string, otp: string | undefined) => {
    const { user, session } = ctx.context.session;
    if (otp) return changeWallet(options, ctx.context, user, owner, otp, [keepStarknetWallet(user.id, owner, true)]);
    const payout = (await readAccountWallets(options.db, realmsIdOf(ctx)))?.address ?? null;
    if (payout === null && user.emailVerified && isFreshSignIn(session))
      return linkFirstWallet(options, user, owner, [keepStarknetWallet(user.id, owner, true)]);
    await keepStarknetWallet(user.id, owner, false)
      .run()
      .catch(() => {
        throw new APIError("CONFLICT", { message: "WALLET_LINKED_ELSEWHERE" });
      });
  };

  return {
    id: "sign-in-with-starknet",
    schema: {
      user: {
        fields: {
          address: { type: "string", unique: true, required: false, input: false },
          walletLinkedAt: { type: "number", required: false, input: false },
          starknetWallet: { type: "string", unique: true, required: false, input: false },
        },
      },
    },
    endpoints: {
      nonce: createAuthEndpoint(
        "/siws/nonce",
        { method: "POST", body: z.object({ address: z.string() }), use: [sessionMiddleware] },
        async (ctx) => {
          const nonce = [...crypto.getRandomValues(new Uint8Array(32))]
            .map((byte) => byte.toString(16).padStart(2, "0"))
            .join("");
          await ctx.context.internalAdapter.createVerificationValue({
            identifier: `siws_${realmsIdOf(ctx)}_${normalizeStarknetAddress(ctx.body.address)}`,
            value: nonce,
            expiresAt: new Date(Date.now() + NONCE_LIFETIME_MS),
          });
          return { nonce, realmsId: realmsIdOf(ctx) };
        },
      ),
      link: createAuthEndpoint(
        "/siws/link",
        { method: "POST", body: SiwsProof.extend({ otp: EmailCode.optional() }), use: [sessionMiddleware] },
        async (ctx) => {
          const owner = await verifyProof(ctx, ctx.body);
          await refuseWalletOfAnotherAccount(ctx, owner);
          await linkProvenWallet(ctx, owner, ctx.body.otp);
          return ctx.json({ address: owner });
        },
      ),
      payout: createAuthEndpoint(
        "/siws/payout",
        { method: "POST", body: z.object({ otp: EmailCode }), use: [sessionMiddleware] },
        async (ctx) => {
          const wallet = (await readAccountWallets(options.db, realmsIdOf(ctx)))?.starknetWallet ?? null;
          if (wallet === null) throw new APIError("BAD_REQUEST", { message: "NO_STARKNET_WALLET" });
          await changeWallet(options, ctx.context, ctx.context.session.user, wallet, ctx.body.otp);
          return ctx.json({ address: wallet });
        },
      ),
      unlink: createAuthEndpoint(
        "/siws/unlink",
        { method: "POST", body: z.object({ otp: EmailCode }), use: [sessionMiddleware] },
        async (ctx) => {
          const { user } = ctx.context.session;
          await changeWallet(options, ctx.context, user, null, ctx.body.otp, [
            options.db
              .prepare(`UPDATE "user" SET "starknetWallet" = NULL WHERE "id" = ? AND "address" IS NULL`)
              .bind(user.id),
          ]);
          return ctx.json({ address: null });
        },
      ),
    },
  } satisfies BetterAuthPlugin;
};
