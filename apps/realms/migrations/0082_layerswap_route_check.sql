create table "layerswap_route_check" (
  "id" integer primary key check ("id" = 1),
  "checked_at" integer not null,
  "routes" text,
  "failure" text
);
