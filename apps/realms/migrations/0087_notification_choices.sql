alter table "notification_preferences" add column "choices" text not null default '{}';

update "notification_preferences"
set "choices" = '{"guard-attacked":false,"guard-fell":false,"aspect-site-attacked":false,"site-lost":false,"day-open":false,"army-rested":false,"site-vulnerable":false,"deliveries":false,"gift-arrived":false,"season-results":false,"direct-message":false,"mention":false}'
where "level" = 'off';

update "notification_preferences" set "choices" = '{"deliveries":true}' where "level" = 'all';

insert into "notification_preferences" ("owner", "revision", "choices")
select distinct "owner", 0, '{"guard-attacked":false,"guard-fell":false,"aspect-site-attacked":false,"site-lost":false,"day-open":false,"army-rested":false,"site-vulnerable":false,"deliveries":false,"gift-arrived":false,"season-results":false,"direct-message":false,"mention":false}'
from "notification_push_subscriptions"
where "owner" not in (select "owner" from "notification_preferences");

alter table "notification_preferences" drop column "level";
