alter table "seal_grants" add column "chain_id" text;
alter table "seal_grants" add column "game_id" integer;
alter table "seal_grants" add column "refused_games" text not null default '';
