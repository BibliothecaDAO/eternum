alter table "external_payment_quotes" add column "reported_tx_hash" text;
create table "evm_treasury_scans" (
  "chain_id" integer primary key,
  "through_block" integer not null
);
