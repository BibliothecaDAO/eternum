alter table "seal_codes" add column "season_chain" text;
alter table "seal_codes" add column "season_game" integer;
alter table "seal_codes" add column "season_granted_at" integer;
drop index "seal_codes_owner_kind_unique";
create unique index "seal_codes_unbound_unique" on "seal_codes" ("owner", "kind")
  where "owner" is not null and "season_game" is null;
create unique index "seal_codes_season_unique" on "seal_codes" ("owner", "kind", "season_chain", "season_game")
  where "season_game" is not null;
