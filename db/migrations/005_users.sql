-- 005_users: the users of the studio and their roles (server/studio-policy.ts). Joe is the owner:
-- he signs in with STUDIO_PASSWORD until he has a password hash. Each passkey now belongs to a
-- user, and a post has the user who made it (the rule editor-own-post reads it).
-- Run it just before the deploy: until then, the live code cannot add a passkey (user_id is
-- not null).
-- Down: alter table posts drop column created_by; alter table studio_passkeys drop column
-- user_id; drop table users.
create table users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique check (username = lower(username)),
  name text,
  role text not null check (role in ('owner', 'editor', 'moderator')),
  password_hash text,
  created_at timestamptz not null default now()
);

insert into users (username, name, role) values ('joe', 'Joe Gaudet', 'owner');

alter table studio_passkeys add column user_id uuid references users (id) on delete cascade;
update studio_passkeys set user_id = (select id from users where username = 'joe');
alter table studio_passkeys alter column user_id set not null;
create index studio_passkeys_user on studio_passkeys (user_id);

alter table posts add column created_by uuid references users (id) on delete set null;
