create table "referral_leaders" (
  "realms_id" text not null references "user" ("realmsId") on delete cascade,
  "chain_id" text not null,
  "game_id" integer not null,
  "added_at" integer not null,
  "removed_at" integer,
  "closed_at" integer,
  "fixed_cents" integer,
  primary key ("realms_id", "chain_id", "game_id")
);

create table "referral_friends" (
  "leader" text not null references "user" ("realmsId") on delete cascade,
  "friend" text references "user" ("realmsId") on delete cascade,
  "chain_id" text not null,
  "game_id" integer not null,
  "place" integer not null check ("place" > 0),
  "counted_at" integer not null,
  "freed_at" integer,
  unique ("friend", "chain_id", "game_id")
);

create unique index "referral_friends_place" on "referral_friends" ("leader", "chain_id", "game_id", "place")
  where "freed_at" is null;

create table "referral_bank" (
  "id" text primary key,
  "leader" text not null references "user" ("realmsId") on delete cascade,
  "kind" text not null check ("kind" in ('gift', 'cashout')),
  "cents" integer not null check ("cents" > 0),
  "friend" text,
  "fragments" integer,
  "chain_id" text not null,
  "game_id" integer not null,
  "status" text not null default 'pending' check ("status" in ('pending', 'done', 'refunded')),
  "created_at" integer not null
);

create index "referral_bank_leader" on "referral_bank" ("leader");

create index "realms_accounts_realms_id" on "realms_accounts" ("realmsId");
