ALTER TABLE "user" ADD COLUMN "starknetWallet" TEXT;
CREATE UNIQUE INDEX "user_starknet_wallet" ON "user" ("starknetWallet");
UPDATE "user" SET "starknetWallet" = "address"
  WHERE "address" IS NOT NULL AND "address" NOT IN (SELECT address FROM default_wallets);
