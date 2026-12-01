create table "opening_progress_by_season" (
  "owner" text not null references "user" ("realmsId") on delete cascade,
  "season" text not null default '',
  "moment" text not null,
  "kind" text not null check ("kind" in ('reached', 'seen')),
  primary key ("owner", "season", "moment", "kind")
);

insert into "opening_progress_by_season" ("owner", "season", "moment", "kind")
select "owner", '', "moment", "kind" from "opening_progress";

drop table "opening_progress";

alter table "opening_progress_by_season" rename to "opening_progress";
