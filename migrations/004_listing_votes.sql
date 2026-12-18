create table if not exists listing_votes (
  listing_id text not null,
  voter_key text not null,
  voter_name text not null,
  choice text not null,
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now')),
  primary key (listing_id, voter_key),
  check (choice in ('yes', 'maybe', 'no')),
  check (length(voter_key) between 1 and 40),
  check (length(voter_name) between 1 and 40)
);

create index if not exists listing_votes_listing_idx on listing_votes (listing_id);
