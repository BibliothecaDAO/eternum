create table "first_purchase_gifts" (
  "receipt" text primary key references "store_receipts" ("receipt"),
  "owner" text not null,
  "chain_id" text not null,
  "game_id" integer not null,
  "status" text not null default 'pending' check ("status" in ('pending', 'delivered')),
  "created_at" integer not null
);
create unique index "first_purchase_gifts_delivered" on "first_purchase_gifts" ("owner") where "status" = 'delivered';
create index "first_purchase_gifts_pending" on "first_purchase_gifts" ("created_at") where "status" = 'pending';
