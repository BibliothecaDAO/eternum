create table "account_first_touch" (
  "realmsId" text primary key references "user" ("realmsId") on delete cascade,
  "referrer_host" text,
  "utm_source" text,
  "utm_medium" text,
  "utm_campaign" text,
  "via" text,
  "channel" text not null,
  "at" text not null
);
