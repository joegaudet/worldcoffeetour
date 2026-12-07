-- 002_community: cafe suggestions, rate limit events, and a comment index. Down: drop index comments_post_state_created; drop table rate_events; drop table suggestions (in this order).
create table suggestions (
  id uuid primary key default gen_random_uuid(),
  cafe_name text not null check (length(cafe_name) between 1 and 120),
  city text not null default '' check (length(city) <= 120),
  order_note text not null default '' check (length(order_note) <= 300),
  state text not null default 'new' check (state in ('new', 'done', 'removed')),
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create table rate_events (
  id bigserial primary key,
  ip_hash text not null,
  kind text not null,
  at timestamptz not null default now()
);
create index rate_events_ip_kind_at on rate_events (ip_hash, kind, at);

create index comments_post_state_created on comments (post_id, state, created_at);
