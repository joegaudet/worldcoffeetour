-- 003_studio_passkeys: the passkeys of the studio sign-in. Down: drop table studio_passkeys.
create table studio_passkeys (
  id text primary key,
  public_key bytea not null,
  counter bigint not null default 0,
  transports text[] not null default '{}',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
