-- 008_publish_claim: one publish step at a time for each post, so two publishes at the same time
-- (two tabs, or the button and the runner of "Post later") cannot make two Instagram posts. The
-- claim ends at this time, also when the server stopped. Apply it before the code that uses it:
-- the code that is live does not read the column.
-- ig_made_from is a hash of the caption and the photos of the kept Instagram containers: after an
-- edit, the publish makes them again.
-- Down: alter table posts drop column publish_claimed_until, drop column ig_made_from;
alter table posts add column publish_claimed_until timestamptz,
  add column ig_made_from text;

-- Before, a publish by the button kept the "Post later" time. Such a time published the post again
-- when it became a draft.
update posts set publish_at = null, publish_error = null
  where status <> 'draft' and publish_at is not null;
