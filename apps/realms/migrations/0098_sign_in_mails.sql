create table "sign_in_mails" (
  "day" text not null,
  "network" text not null,
  "asked" integer not null,
  "returned" integer not null default 0,
  primary key ("day", "network")
) without rowid;
