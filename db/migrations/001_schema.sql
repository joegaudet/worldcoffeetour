-- 001_schema: the tables of the World Coffee Tour. Down: drop the six tables (see the PRD).
create table cafes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  instagram text,
  website text,
  address text,
  neighbourhood text,
  city text,
  country text,
  continent text,
  lat double precision,
  lng double precision,
  unique nulls not distinct (name, city)
);

create table trips (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  starts_on date,
  ends_on date,
  summary text
);

create table posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  visited_on date not null,
  rating text check (rating in ('1', '2', '3', '4', '5', '5+')),
  status text not null default 'draft' check (status in ('draft', 'published', 'archived')),
  title text not null,
  caption text not null default '',
  story jsonb,
  tasting jsonb,
  cafe_id uuid references cafes (id),
  trip_id uuid references trips (id),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    to_tsvector('simple', coalesce(title, '') || ' ' || coalesce(caption, ''))
  ) stored
);
create index posts_search on posts using gin (search);
create index posts_status_visited on posts (status, visited_on desc);

create table photos (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts (id) on delete cascade,
  position int not null,
  blob_url text,
  source_url text not null,
  caption text,
  width int,
  height int,
  unique (post_id, position)
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references posts (id) on delete cascade,
  author_name text not null check (length(author_name) between 1 and 80),
  body text not null check (length(body) between 1 and 1000),
  state text not null default 'pending' check (state in ('pending', 'approved', 'removed')),
  created_at timestamptz not null default now()
);

create table ig_media (
  ig_media_id text primary key,
  permalink text,
  caption text,
  taken_at date,
  post_id uuid references posts (id) on delete set null
);
