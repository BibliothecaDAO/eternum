create table "operator_credits" (
  "id" text not null,
  "realms_id" text not null,
  "chain_id" text not null,
  "game_id" integer not null,
  "kind" text not null check ("kind" in ('fragments', 'pack', 'seal', 'code')),
  "amount" integer,
  "pack_id" text,
  "code_kind" text check ("code_kind" in ('seal', 'welcome-pack')),
  "label" text not null,
  "status" text not null default 'pending' check ("status" in ('pending', 'done')),
  "created_at" integer not null,
  primary key ("id", "kind", "chain_id", "game_id")
);

create index "operator_credits_owner" on "operator_credits" ("realms_id", "created_at");
