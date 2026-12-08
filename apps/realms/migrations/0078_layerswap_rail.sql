create table "external_payment_quotes_next" (
  "id" text primary key,
  "owner" text references "user" ("realmsId") on delete set null,
  "chain_id" text not null,
  "game_id" integer not null,
  "fragments" integer not null check ("fragments" > 0),
  "cents" integer not null check ("cents" > 0),
  "rail" text not null check ("rail" in ('evm', 'solana', 'layerswap')),
  "network_chain_id" integer,
  "token" text not null,
  "treasury" text not null,
  "units" text not null,
  "expires_at" integer not null,
  "created_at" integer not null,
  "tx_hash" text unique,
  "receipt" text unique,
  "refused" integer not null default 0,
  "payer" text,
  "paid_units" text,
  "refund_transaction" text,
  "target_kind" text not null default 'fragments' check ("target_kind" in ('fragments', 'pack', 'seal')),
  "pack_id" text,
  "gift" integer not null default 0 check ("gift" in (0, 1)),
  "reported_tx_hash" text,
  "swap_id" text unique,
  "source_network" text,
  "source_token" text,
  "source_address" text
);
insert into "external_payment_quotes_next" ("id", "owner", "chain_id", "game_id", "fragments", "cents", "rail",
  "network_chain_id", "token", "treasury", "units", "expires_at", "created_at", "tx_hash", "receipt", "refused", "payer",
  "paid_units", "refund_transaction", "target_kind", "pack_id", "gift", "reported_tx_hash")
select "id", "owner", "chain_id", "game_id", "fragments", "cents", "rail", "network_chain_id", "token", "treasury", "units",
  "expires_at", "created_at", "tx_hash", "receipt", "refused", "payer", "paid_units", "refund_transaction", "target_kind",
  "pack_id", "gift", "reported_tx_hash"
from "external_payment_quotes";
drop table "external_payment_quotes";
alter table "external_payment_quotes_next" rename to "external_payment_quotes";
create index "external_payment_quotes_owner" on "external_payment_quotes" ("owner", "created_at");
create index "external_payment_quotes_confirming" on "external_payment_quotes" ("tx_hash") where "tx_hash" is not null and "refused" = 0;
create index "external_payment_quotes_open_swaps" on "external_payment_quotes" ("created_at") where "swap_id" is not null and "tx_hash" is null and "refused" = 0;
