alter table "seal_codes" add column "gift_event_id" text;
alter table "seal_codes" add column "gifted_by" text references "user" ("realmsId") on delete set null;
create unique index "seal_codes_gift_event_id_unique" on "seal_codes" ("gift_event_id");
create index "seal_codes_gifted_by_idx" on "seal_codes" ("gifted_by") where "gifted_by" is not null;
