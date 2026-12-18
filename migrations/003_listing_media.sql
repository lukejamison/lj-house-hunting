create table if not exists listing_media (
  id text primary key,
  listing_id text not null,
  kind text not null,
  content_type text not null,
  name text not null default '',
  bytes integer not null default 0,
  storage text not null,
  locator text not null unique,
  created_at text not null default (datetime('now')),
  check (kind in ('photo', 'video')),
  check (storage in ('local', 'blob')),
  check (bytes >= 0)
);

create index if not exists listing_media_listing_idx on listing_media (listing_id, created_at);
