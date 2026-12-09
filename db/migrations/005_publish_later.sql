-- 005_publish_later: "Post later" in the studio. The runner (/api/cron/publish) publishes a draft
-- after its publish_at, and keeps the reason of a failure. Only additions, so the code that is
-- live keeps working.
-- Down: alter table posts drop column publish_at, drop column publish_error;
alter table posts add column publish_at timestamptz,
  add column publish_error text;

create index posts_publish_at on posts (publish_at) where publish_at is not null;
