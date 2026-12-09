-- 004_field_capture: clips and voice takes of a cafe capture, and the Instagram publish of the
-- studio. Only additions, so the code that is live keeps working.
-- Down: drop table narrations; drop the added columns of photos and posts.
alter table photos add column media_type text, add column poster_url text;

alter table posts add column ig_children text[] not null default '{}',
  add column ig_container_id text,
  add column ig_media_id text,
  add column ig_permalink text;

create table narrations (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts (id) on delete cascade,
  blob_url text not null,
  media_type text not null,
  duration_seconds int,
  transcript text,
  status text not null default 'uploaded' check (status in ('uploaded', 'transcribed', 'failed')),
  created_at timestamptz not null default now()
);

create index narrations_post on narrations (post_id, created_at);
