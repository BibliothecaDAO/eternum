create table "refused_payments" (
  "receipt" text primary key,
  "rail" text not null,
  "tx_hash" text not null,
  "owner" text,
  "refused_at" integer not null
);
create index "refused_payments_hash" on "refused_payments" ("tx_hash");
alter table "store_receipts" add column "refund_transaction" text
  check ("refund_transaction" is null or "outcome" = 'unfulfilled_closed');
