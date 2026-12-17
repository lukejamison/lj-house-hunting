create table if not exists listings (
  id text primary key,
  address text not null,
  place text not null default '',
  latitude double precision not null,
  longitude double precision not null,
  found_on date not null,
  found_by text not null default '',
  status text not null,
  price integer,
  beds integer,
  baths numeric(4,1),
  sqft integer,
  listing_url text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint listings_status_check check (
    status in ('not_viewed', 'viewed', 'active', 'pending', 'dismissed')
  ),
  constraint listings_latitude_check check (latitude >= -90 and latitude <= 90),
  constraint listings_longitude_check check (longitude >= -180 and longitude <= 180),
  constraint listings_price_check check (price is null or price >= 0),
  constraint listings_beds_check check (beds is null or beds >= 0),
  constraint listings_baths_check check (baths is null or baths >= 0),
  constraint listings_sqft_check check (sqft is null or sqft >= 0)
);

create index if not exists listings_found_on_idx on listings (found_on desc);
