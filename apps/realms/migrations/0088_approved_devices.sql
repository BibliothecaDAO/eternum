create table "approved_devices" (
  "account" text not null,
  "deviceKey" text not null,
  "approvedAt" integer not null,
  primary key ("account", "deviceKey")
);
