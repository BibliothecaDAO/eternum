create table "seal_codes_by_kind" (
  "code_hash" text primary key,
  "label" text not null,
  "kind" text not null default 'seal' check ("kind" in ('seal', 'welcome-pack')),
  "expires_at" integer,
  "owner" text references "user" ("realmsId") on delete cascade,
  "redeemed_at" integer,
  "gift_event_id" text,
  "gifted_by" text references "user" ("realmsId") on delete set null,
  check (("owner" is null) = ("redeemed_at" is null))
);
insert into "seal_codes_by_kind" ("code_hash", "label", "expires_at", "owner", "redeemed_at", "gift_event_id", "gifted_by")
  select "code_hash", "label", "expires_at", "owner", "redeemed_at", "gift_event_id", "gifted_by" from "seal_codes";
drop table "seal_codes";
alter table "seal_codes_by_kind" rename to "seal_codes";
create unique index "seal_codes_owner_kind_unique" on "seal_codes" ("owner", "kind") where "owner" is not null;
create unique index "seal_codes_gift_event_id_unique" on "seal_codes" ("gift_event_id");
create index "seal_codes_gifted_by_idx" on "seal_codes" ("gifted_by") where "gifted_by" is not null;

create table "seal_grants_by_kind" (
  "owner" text not null references "user" ("realmsId") on delete cascade,
  "kind" text not null default 'seal' check ("kind" in ('seal', 'welcome-pack')),
  "queued_at" integer not null,
  primary key ("owner", "kind")
);
insert into "seal_grants_by_kind" ("owner", "queued_at") select "owner", "queued_at" from "seal_grants";
drop table "seal_grants";
alter table "seal_grants_by_kind" rename to "seal_grants";
