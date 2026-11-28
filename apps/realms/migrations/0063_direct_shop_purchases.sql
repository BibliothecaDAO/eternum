alter table "fragment_quotes" add column "target_kind" text not null default 'fragments' check ("target_kind" in ('fragments', 'pack', 'seal'));
alter table "fragment_quotes" add column "pack_id" text;

alter table "external_payment_quotes" add column "target_kind" text not null default 'fragments' check ("target_kind" in ('fragments', 'pack', 'seal'));
alter table "external_payment_quotes" add column "pack_id" text;

alter table "stripe_payment_intents" add column "target_kind" text not null default 'fragments' check ("target_kind" in ('fragments', 'pack', 'seal'));
alter table "stripe_payment_intents" add column "pack_id" text;

create table "direct_shop_fulfillments" (
  "receipt" text primary key,
  "owner" text not null,
  "chain_id" text not null,
  "game_id" integer not null,
  "target_kind" text not null check ("target_kind" in ('pack', 'seal')),
  "pack_id" text,
  "status" text not null default 'pending' check ("status" in ('pending', 'delivered', 'refused')),
  "created_at" integer not null
);

create index "direct_shop_fulfillments_pending" on "direct_shop_fulfillments" ("status", "created_at");
create index "direct_shop_fulfillments_owner_game" on "direct_shop_fulfillments" ("owner", "chain_id", "game_id", "target_kind", "pack_id");
