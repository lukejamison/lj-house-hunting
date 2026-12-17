# Shortlist

A family map for houses you're looking at, from Santa Monica through Redondo Beach and Torrance. Drop a pin, paste a Zillow listing link, note the day you found it, and mark it not viewed, viewed, active, pending, or dismissed.

A full `zillow.com/homedetails/…` link fills the address, drops the pin, and saves the link. Zillow blocks other sites from reading the listing page, so price, size, and the elementary, middle, and high school scores stay for you to type.

The street map is [OpenFreeMap](https://openfreemap.org/) (a Mapbox-style vector map, no API key). Satellite is Esri World Imagery. Neither needs a Google or Mapbox bill.

## Run it locally

```bash
npm install
npm run dev
```

Houses are stored in `.pglite/` on this computer. That folder is not committed.

## Deploy on Vercel

1. Import this repo in Vercel. The framework is Next.js.
2. Add the Neon Postgres integration (Storage → Neon). It sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
3. Deploy. The build applies `migrations/` when `DATABASE_URL` is set.
4. Under Settings → Deployment Protection, turn on a password and share it with the family so the list isn't public.

Until Neon is connected, the map still opens on the South Bay, but houses are not saved on Vercel.

No Mapbox token is required. To switch the street style later, change `STREET_STYLE` in `src/lib/map-style.ts`.
